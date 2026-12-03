//const { add } = require("firebase/firestore/pipelines");

window.tocar = window.tocar || function () {};

const socket = io();
let salaAtual = null;

// ===== SESSÃO ONLINE: guardar a sala atual =====
// (o servidor emite 'salaCriada' quando você cria uma sala,
//  e 'entrouSala' quando você entra numa sala existente)
socket.on('salaCriada', cod => {
  salaAtual = cod;
  salvarSessao();
});

socket.on('entrouSala', cod => {
  store.del('jogoOffline');
  salaAtual = cod;
  salvarSessao();
});

// ===== ARMAZENAMENTO SEGURO (nunca lança erro, mesmo cheio/bloqueado) =====
const store = {
  get(k, padrao = null) {
    try { const v = localStorage.getItem(k); return v === null ? padrao : v; }
    catch (e) { return padrao; }
  },
  set(k, v) {
    try { localStorage.setItem(k, v); return true; }
    catch (e) { return false; }        // cheio, modo privado ou bloqueado
  },
  del(k) {
    try { localStorage.removeItem(k); } catch (e) {}
  }
};

const PID = (() => {
  let p = store.get('pid');
  if (!p) {
    p = Math.random().toString(36).slice(2) + Date.now().toString(36);
    store.set('pid', p);               // se falhar, o PID vale só nesta aba
  }
  return p;
})();

const salvarSessao = () => store.set('sessao', JSON.stringify({ codigo: salaAtual, nome: NOME }));
const limparSessao = () => store.del('sessao');

// 🟢 NOVO: Tentar reconectar automaticamente se o jogador recarregar a página
const sessaoSalva = store.get('sessao');
if (sessaoSalva) {
  try {
    const { codigo, nome } = JSON.parse(sessaoSalva);
    if (codigo) {
      // Avisa o servidor para reconectar com o mesmo PID
      socket.on('connect', () => {
        socket.emit('reconectar', { codigo, pid: PID });
      });
    }
  } catch (e) { limparSessao(); }
}

const $ = s => document.querySelector(s);
const R = n => 'R$ ' + n.toLocaleString('pt-BR');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ===== TIMER LOCAL (MODO OFFLINE/IA) =====
let timerOffline = null;

function iniciarTimerOffline(tempo) {
    const el = document.getElementById('timerTurno');
    if (!el) return;
    
    // Cancela timer anterior
    if (timerOffline) clearInterval(timerOffline);
    
    el.style.display = 'block';
    el.style.color = '#f2c500';
    el.style.fontSize = '22px';
    el.style.fontWeight = 'bold';
    
    let segundos = Math.floor(tempo / 1000);
    el.textContent = `⏰ ${segundos}s`;
    
    timerOffline = setInterval(() => {
        segundos--;
        if (segundos < 0) {
            clearInterval(timerOffline);
            el.style.display = 'none';
            // 🚨 Tempo esgotado no offline: rola automaticamente
            if (G.p[G.cur] && !G.p[G.cur].ai && !G.busy && !G.rolled) {
                rolar();
            }
        } else {
            el.textContent = `⏰ ${segundos}s`;
        }
    }, 1000);
}

function pararTimerOffline() {
    const el = document.getElementById('timerTurno');
    if (el) el.style.display = 'none';
    if (timerOffline) clearInterval(timerOffline);
}


// ===== JANELA MODAL COM EFEITO FLIP 3D =====
function ask(titulo, corpo, botoes = ['OK'], tema = null, dono = null, autoFecharMs = 0) {
  return new Promise(res => {
    const carta = document.getElementById('cartaElemento');
    const frente = carta.querySelector('.carta-frente');
    const verso = carta.querySelector('.carta-verso');

    carta.classList.remove('virada');
    frente.classList.remove('bonus', 'onus');

    // 🟢 NOVO: Lógica do nome do jogador
    const elDono = document.getElementById('m-dono');
    if (dono) {
      elDono.textContent = `Ação de: ${dono.name}`;
      elDono.style.color = dono.cor || '#10244d'; // Usa a cor do peão
      elDono.classList.add('ativo');
    } else {
      elDono.classList.remove('ativo');
    }

    document.getElementById('mt').innerHTML = titulo;
    document.getElementById('mb').innerHTML = corpo;
    const box = document.getElementById('mbtn'); 
    box.innerHTML = '';
    botoes.forEach((txt, i) => {
      const b = document.createElement('button');
      b.textContent = txt;
      b.onclick = () => { 
        document.getElementById('modal').hidden = true;
        res(i); 
      };
      box.appendChild(b);
    });

    if (tema) {
      frente.classList.add(tema);
    } else {
      frente.style.background = '#fff';
      frente.style.color = '#10244d';
      frente.style.borderColor = '#1d6fc4';
    }

    document.getElementById('modal').hidden = false;

    setTimeout(() => {
      carta.classList.add('virada');
    }, 600);

    // ⏱️ Fecha sozinha (usado nas cartas da IA): sem botão OK
    if (autoFecharMs > 0) {
      setTimeout(() => {
        document.getElementById('modal').hidden = true;
        res(0);
      }, autoFecharMs);
    }
  });
}

async function perguntarDoacao() {
  return new Promise(res => {
    const carta = document.getElementById('cartaElemento');
    const frente = carta.querySelector('.carta-frente');

    carta.classList.remove('virada');
    frente.classList.remove('bonus', 'onus');
    frente.style.background = '#fff';
    frente.style.color = '#10244d';
    frente.style.borderColor = '#1d6fc4';

    // 🟢 AQUI: Pega quem é o jogador atual para mostrar o nome
    const p = G.p[G.cur];
    const elDono = document.getElementById('m-dono');
    
    if (p) {
      elDono.textContent = `Ação de: ${p.name}`;
      elDono.style.color = p.cor || '#d62d2d';
      elDono.classList.add('ativo');
    } else {
      elDono.classList.remove('ativo');
    }

    document.getElementById('mt').innerHTML = '🚪 Sair da Partida';
    document.getElementById('mt').style.color = '#d62d2d';

    document.getElementById('mb').innerHTML = `
      <p style="margin-bottom:12px">Você está abandonando a partida.<br>O que deseja fazer com seus bens?</p>
      <div style="display:flex; flex-direction:column; gap:8px">
        <button onclick="window._resDoacao('todos')" style="background:#43c04a; color:#fff; border:0; padding:10px; border-radius:8px; font-weight:bold; cursor:pointer">🤝 Doar para todos</button>
        <button onclick="window._resDoacao('jogador')" style="background:#0b6fd6; color:#fff; border:0; padding:10px; border-radius:8px; font-weight:bold; cursor:pointer">👤 Escolher um jogador</button>
        <button onclick="window._resDoacao('banco')" style="background:#f2c500; color:#10244d; border:0; padding:10px; border-radius:8px; font-weight:bold; cursor:pointer">🏦 Vender ao Banco (por 50%)</button>
      </div>
    `;

    document.getElementById('mbtn').innerHTML = '';
    document.getElementById('modal').hidden = false;

    // Vira a carta após 600ms
    setTimeout(() => carta.classList.add('virada'), 600);

    window._resDoacao = (escolha) => {
      let alvoId = null;
      if (escolha === 'jogador') {
        const outros = MODO === 'online' ? G.p.filter(x => x.id !== socket.id && !x.out) : G.p.filter((x, i) => i !== G.cur && !x.out);
        if (outros.length === 0) {
          // Se não tiver ninguém para doar, volta para a tela de escolha principal
          alert('Não há outros jogadores ativos!');
          return;
        }
        
        let opcoes = outros.map(o => `<option value="${o.id || o.name}">${o.name}</option>`).join('');
        document.getElementById('mb').innerHTML = `
          <p>Escolha quem vai receber tudo:</p>
          <select id="selectDoacao" style="width:100%; padding:8px; margin:10px 0; border-radius:8px; border:1px solid #ccc; font-size:16px">
            ${opcoes}
          </select>
          <button onclick="window._resDoacao('confirmarJogador')" style="background:#0b6fd6; color:#fff; width:100%; padding:10px; border-radius:8px; border:0; font-weight:bold">Confirmar Doação</button>
        `;
        return;
      } else if (escolha === 'confirmarJogador') {
        const sel = document.getElementById('selectDoacao');
        alvoId = sel.options[sel.selectedIndex].value;
        escolha = 'jogador';
      }

      document.getElementById('modal').hidden = true;
      res({ acao: escolha, alvoId });
    };
  });
}

// ===== CASAS E ALUGUEL =====
const CUSTO_CASA = {rosa:120000, azul:50000, vermelho:75000, amarelo:150000,
                    laranja:80000, vclaro:100000, vescuro:100000, roxo:115000};
// sem casa = 10% do preço; cada casa dobra; hotel = 5 casas (x32)
// 'hotel' = QUANTIDADE de hotéis. Cada hotel cobra 32x o valor base; as casas soltas (0 a 4) somam por cima.
const aluguelProp = (c, casas, hotel) => {
  const base = c.p * 0.1, n = Number(hotel) || 0;
  if (n <= 0) return base * Math.pow(2, casas);
  return n * base * 32 + (casas > 0 ? base * Math.pow(2, casas) : 0);
};

// ganhos/perdas: online vêm do servidor, offline são contados aqui
const perdasDe = p => MODO === 'online' ? (p.gasto || 0) : (totalGasto[p.name] || 0);
const ganhosDe = p => MODO === 'online' ? (p.ganho || 0) : (totalGanho[p.name] || 0);

// evita HTML injetado por nomes de jogadores
const esc = t => String(t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// ===== AVISOS GRANDES NO MEIO DO TABULEIRO =====
(function () {
  const st = document.createElement('style');
  st.textContent = `
  .aviso{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;z-index:8;pointer-events:none;animation:avIn .35s ease-out}
  .aviso.sai{animation:avOut .35s ease-in forwards}
  .av-box{background:#06163df5;border:.5cqw solid var(--cor);box-shadow:0 0 4cqw var(--cor);border-radius:2cqw;padding:2.5cqw 5cqw;text-align:center;max-width:72%}
  .av-emoji{font-size:clamp(40px,10cqw,110px);line-height:1.1}
  .av-tit{font-family:Orbitron,'Segoe UI',sans-serif;font-weight:800;font-size:clamp(18px,4.2cqw,46px);color:#fff;text-shadow:0 0 12px var(--cor)}
  .av-txt{font-size:clamp(13px,2.4cqw,26px);color:#ffe36b;margin-top:.8cqw}
  @keyframes avIn{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:scale(1)}}
  @keyframes avOut{to{opacity:0;transform:scale(1.15)}}
  .aviso-prisao{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;z-index:100;pointer-events:none;background:#0007;animation:avIn .35s ease-out}
  .aviso-prisao.sai{animation:avOut .35s ease-in forwards}
  .ap-box{background:#2a0606f5;border:4px solid #ff3b3b;box-shadow:0 0 40px #ff3b3b;border-radius:20px;padding:24px 40px;text-align:center;max-width:90vw}
  .ap-emoji{font-size:clamp(56px,14vw,120px);line-height:1.1}
  .ap-tit{font-family:Orbitron,'Segoe UI',sans-serif;font-weight:800;font-size:clamp(20px,5vw,44px);color:#fff;text-shadow:0 0 12px #ff3b3b}
  .ap-txt{font-size:clamp(14px,2.8vw,26px);color:#ffe36b;margin-top:8px}`;
  document.head.appendChild(st);
})();

(function () {
  const st = document.createElement('style');
  st.textContent = `
  .logo-texto{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;
    font-family:Orbitron,'Segoe UI',sans-serif;font-weight:800;font-size:clamp(18px,4.6cqw,52px);line-height:1.15;color:#fff;
    text-shadow:0 0 1.2cqw #00e5ff,0 0 2.5cqw #00e5ff88}
  .logo-texto span{color:#f2c500;text-shadow:0 0 1.2cqw #f2c500}
  body.assistindo #botoes{display:none!important}
  #faixaAssistindo{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:50;background:#06163df0;color:#7fdcff;
    border:1px solid #00e5ff;border-radius:20px;padding:6px 16px;font-size:14px;font-weight:700;box-shadow:0 0 14px #00e5ff66;pointer-events:none}`;
  document.head.appendChild(st);
})();

let filaAviso = Promise.resolve();
function aviso(emoji, titulo, texto = '', cor = '#00e5ff', ms = 2300, som = '') {
  filaAviso = filaAviso.then(() => new Promise(res => {
    const board = $('#board');
    if (!board) return res();
    if (som) { try { tocar(som); } catch (e) {} } // 🔊 som do aviso (nome = tipo do aviso)
    if (getComputedStyle(board).position === 'static') board.style.position = 'relative';
    const el = document.createElement('div');
    el.className = 'aviso'; el.setAttribute('role','alert');
    el.style.setProperty('--cor', cor);
    el.innerHTML = `<div class="av-box"><div class="av-emoji">${emoji}</div><div class="av-tit">${titulo}</div>${texto ? `<div class="av-txt">${texto}</div>` : ''}</div>`;
    el.setAttribute('role','alert');
    board.appendChild(el);
    setTimeout(() => { el.classList.add('sai'); setTimeout(() => { el.remove(); res(); }, 350); }, ms * ((window.A11Y && A11Y.tempo) || 1));
  }));
  return filaAviso;
}

// 🚓 aviso grande de prisão: cobre a tela inteira, então sempre aparece (IA, multiplayer e online)
function avisoPrisao(titulo, texto = '') {
  try { tocar('preso'); } catch (e) {}
  return new Promise(res => {
    const el = document.createElement('div');
    el.className = 'aviso-prisao'; el.setAttribute('role', 'alert');
    el.innerHTML = `<div class="ap-box"><div class="ap-emoji">🚓</div><div class="ap-tit">${titulo}</div>${texto ? `<div class="ap-txt">${texto}</div>` : ''}</div>`;
    document.body.appendChild(el);
    setTimeout(() => { el.classList.add('sai'); setTimeout(() => { el.remove(); res(); }, 350); },
      2600 * ((window.A11Y && A11Y.tempo) || 1));
  });
}

// lista: [{tipo, nome, valor, jogadorId | eu}]  tipos: preso, visita, ferias, salario, falencia, faliu
function mostrarAvisos(lista) {
  const ps = (lista || []).map(a => {
    const eu = a.eu !== undefined ? a.eu : (a.jogadorId === socket.id);
    const n = esc(a.nome || '');
    let t;
    if (a.tipo === 'preso')
      return avisoPrisao(eu ? 'Você foi preso!' : `${n} foi preso!`, eu ? 'Direto para a Prisão.' : 'Foi para o Camburão!');
    else if (a.tipo === 'ferias')
      t = eu ? ['🏖️', 'Você tirou férias!', 'Aproveite o descanso.', '#00b8d9'] : ['🏖️', `${n} tirou férias!`, '', '#00b8d9'];
    else if (a.tipo === 'salario')
      t = eu ? ['💰', 'Você recebeu o salário!', `+ ${R(a.valor)}`, '#43a047'] : ['💰', `${n} recebeu o salário!`, `+ ${R(a.valor)}`, '#43a047'];
    else if (a.tipo === 'falencia')
      t = eu ? ['💥', 'Você faliu!', `Perdeu metade do saldo: − ${R(a.valor)}`, '#d62d2d'] : ['💥', `${n} faliu!`, `Perdeu metade do saldo: − ${R(a.valor)}`, '#d62d2d'];
    else if (a.tipo === 'faliu')
      t = eu ? ['💥', 'Você perdeu tudo!', 'Você saiu da partida.', '#d62d2d'] : ['💥', `${n} perdeu tudo!`, 'Saiu da partida.', '#d62d2d'];
    else if (a.tipo === 'visita')
      t = eu ? ['🚔', 'Prisão!', 'Perde 1 rodada ou paga R$ 5.000 para sair.', '#ff9800'] : ['🚔', `${n} caiu na Prisão!`, 'Perde 1 rodada ou paga R$ 5.000.', '#ff9800'];
    else if (a.tipo === 'receita')
      t = eu ? ['🏛️', 'Receita Federal!', `Você pagou ${R(a.valor)} de impostos`, '#d62d2d'] : ['🏛️', `${n} caiu na Receita Federal!`, `Pagou ${R(a.valor)} de impostos`, '#d62d2d'];
    else if (a.tipo === 'restituicao')
      t = eu ? ['🤑', 'Restituição!', `Você recebeu + ${R(a.valor)}`, '#43a047'] : ['🤑', `${n} recebeu a Restituição!`, `+ ${R(a.valor)}`, '#43a047'];
    else return Promise.resolve();
    return aviso(t[0], t[1], t[2], t[3], 2300, a.tipo);
  });
  return Promise.all(ps);
}
// modos offline: "eu" = jogador humano contra a IA; no multiplayer local usa o nome
const avisoLocal = (tipo, p, valor) => mostrarAvisos([{ tipo, nome: p.name, valor, eu: MODO === 'ia' && !p.ai }]);

// 📜 ONLINE: escreve no histórico de TODOS o que aconteceu (mesma lista dos avisos)
function logAvisos(lista) {
  (lista || []).forEach(a => {
    const n = esc(a.nome || '');
    const m = {
      preso:       `🚓 ${n} foi preso!`,
      ferias:      `🏖️ ${n} tirou férias!`,
      visita:      `🚔 ${n} caiu na Prisão (perde 1 rodada ou paga R$ 5.000)`,
      salario:     `💰 ${n} passou pelo Início e recebeu o salário (+${R(a.valor || 0)})`,
      receita:     `🏛️ ${n} caiu na Receita Federal e pagou ${R(a.valor || 0)}`,
      restituicao: `🤑 ${n} recebeu a Restituição (+${R(a.valor || 0)})`,
      falencia:    `💥 ${n} faliu! Perdeu metade do saldo (−${R(a.valor || 0)})`
      // 'faliu' o servidor já registra sozinho
    }[a.tipo];
    if (m) addLog(m);
  });
}

// ===== FIM DE JOGO =====
function tabelaResumo(resumo) {
  return '<div style="text-align:left; font-size:13px; max-height:45vh; overflow:auto;">' +
    [...resumo].sort((a, b) => b.patrimonio - a.patrimonio).map((r, k) =>
      `<div style="margin-bottom:8px; padding:6px 8px; border-left:5px solid ${r.cor}; background:#0000000d; border-radius:0 6px 6px 0; ${r.out ? 'opacity:.6;' : ''}">
        <b>${['🥇', '🥈', '🥉'][k] || (k + 1) + 'º'} ${esc(r.name)}${r.out ? ' (saiu/faliu)' : ''}</b><br>
        Patrimônio: ${R(r.patrimonio)}<br>
        <span style="color:#0072B2">▲ Ganhos: ${R(r.ganho)}</span> · <span style="color:#D55E00">▼ Perdas: ${R(r.gasto)}</span>
      </div>`).join('') + '</div>';
}
function resumoLocal() {
  return G.p.map((p, i) => ({ name: p.name, cor: p.cor, patrimonio: patrimonio(p, i), ganho: totalGanho[p.name] || 0, gasto: totalGasto[p.name] || 0, out: !!p.out }));
}
function voltarParaInicio() {
  limparJogoOffline();
   // 🟢 AQUI: Esconde o botão de ranking
  const btn = document.getElementById('btnRankingFlutuante');
  const modal = document.getElementById('modalRanking');
  if(btn) btn.hidden = true;
  if(modal) modal.hidden = true;
  
  limparSessao(); 
   location.reload(); 
  
  
  }

async function fimDeJogo(nome, eu, resumo) {
  limparJogoOffline();
  tocar(eu ? 'vitoria' : 'derrota'); // 🔊
  await aviso('🏆', eu ? 'VOCÊ GANHOU!' : `${esc(nome)} venceu!`,
    eu ? 'Todos os outros jogadores saíram ou faliram.' : 'A partida terminou.', '#f2c500', 3200);
  const r = await ask(eu ? '🏆 Você ganhou!' : `🏆 ${esc(nome)} venceu!`,
    eu ? 'Parabéns! Você foi o último jogador na partida.' : 'A partida acabou. O que deseja fazer?',
    ['Ver ganhos', 'Sair']);
  if (r === 0) await ask('📊 Resultado final', tabelaResumo(resumo), ['Voltar à tela inicial']);
  voltarParaInicio();
}

const COR = {rosa:'#d6409f',roxo:'#7b3fa0',laranja:'#f28c1e',amarelo:'#f2c500',vermelho:'#d62d2d',vclaro:'#7ccc5a',vescuro:'#2e8b3d',azul:'#3ba0d8',preto:'#222'};

// cores dos peões (iguais no modo local e no online). Os peões também têm número, então a cor nunca é a única pista.
const CORES = [['Preta','#212121'],['Rosa','#ec407a'],['Vermelha','#e53935'],['Amarela','#fdd835'],
               ['Azul','#1e88e5'],['Roxa','#8e24aa'],['Verde','#43a047'],['Laranja','#fb8c00']];
const CORES_ONLINE = CORES; // o lobby online usa a mesma lista


// ♿ Número de cada grupo de cor (aparece dentro da faixa colorida da casa)
const GRUPO_NUM = {rosa:'1',roxo:'2',laranja:'3',amarelo:'4',vermelho:'5',vclaro:'6',vescuro:'7',azul:'8',preto:'9'};
// ♿ Tempo extra para ler avisos (1x, 2x, 3x) — vem do painel de acessibilidade
const tempoA11y = () => (window.A11Y && window.A11Y.tempo) || 1;

const P = (n,p,g) => ({n,p,g,t:'p'});
const C = (n,p,a=80000) => ({n,p,a,g:'preto',t:'c'});   // a = aluguel base × dados
const S = {n:'FORTUNA?',t:'s'};
const T = [
 {n:'INÍCIO',t:'in',img:'inicio'}, P('Av. Hermes da Fonseca',100000,'vclaro'), C('Cosern',200000), P('Parrachos de Maracajaú',60000,'vescuro'), P('Av. Itapetinga',200000,'vclaro'),
 P('Av. Roberto Freire',220000,'vermelho'), C('CaboTelecom',150000), P('Rua Princesa Isabel',220000,'vermelho'), P('Av. Salgado Filho',240000,'vermelho'), S,
 {n:'PRISÃO',t:'pr',img:'prisao'}, P('Rua Chile',180000,'azul'), C('Mina Brejuí',200000,100000), P('Ganho do Igapó',180000,'azul'),
 P('Viaduto do Quarto Centenário',200000,'azul'), S, C('Minas de Sal de Macau',150000,60000), P('Tirol',350000,'rosa'),
 {n:'Receita Federal',t:'rf',p:-200000}, P('Petrópolis',400000,'rosa'), {n:'FÉRIAS',t:'fe',img:'feriado'},
 P('Av. Rio Branco',120000,'roxo'), C("Sam's Club",150000), P('Av. Dr. João Medeiros Filho',100000,'roxo'), P('Ponte Newton Navarro',140000,'vescuro'),
 P('Av. Moema Tinoco',200000,'vescuro'), C('Parque Eólico de Rio do Fogo',200000), S, P('Av. Prudente de Morais',160000,'vclaro'),
 P('Praça Cívica',320000,'laranja'), {n:'CAMBURÃO',t:'ca',img:'camburao'}, P('Praça do Relógio (Alecrim)',300000,'laranja'), S,
 P('Av. Afonso Pena',300000,'laranja'), C('Caern',200000), P('Praia de Ponta Negra',280000,'amarelo'), P('Praia do Meio',260000,'amarelo'),
 {n:'Restituição',t:'re',p:150000}, P('Praia da Redinha',260000,'amarelo'), P('Praia de Pipa',300000,'amarelo')
];

const XY = i => i<=10 ? [10,10-i] : i<20 ? [20-i,0] : i<=30 ? [0,i-20] : [i-30,10];

const CARTAS = [
 // ========== SORTE / GANHOS ==========
 ['Seu filho quebrou o braço. Pague R$ 20.000 ao Banco.','m',-20000],
 ['Você ganhou na loteria! Receba R$ 80.000.','m',80000],
 ['Você venceu no bolão! Todos os jogadores lhe pagam R$ 50.000.','all',50000],
 ['Seu carro foi para a oficina. Pague R$ 60.000.','m',-60000],
 ['IPTU atrasado! Pague R$ 100.000.','m',-100000],
 ['Vendeu artesanato em Genipabu! Receba R$ 40.000.','m',40000],
 ['Habeas Corpus! Guarde esta carta para sair da prisão.','free'],
 ['Festa de aniversário: pague R$ 20.000 a cada jogador.','each',20000],
 ['Fiscalização! Vá direto para a prisão.','jail'],
 ['Avance até o Início e receba seu salário.','start'],
 ['Seu time ganhou o Campeonato Potiguar! Receba R$ 120.000.','m',120000],
 ['Passeio de buggy nas dunas: pague R$ 30.000.','m',-30000],
 ['Apostou no América e ele perdeu : pague R$ 50.000','m',-50000],
 ['Apostou no ABC e ele perdeu : pague R$ 50.000','m',-50000],
 ['Apostou no ABC e ele ganhou : receba R$ 40.000','m',40000],
 ['Apostou no América e ele ganhou : receba R$ 40.000','m',40000],
 ['Foi no Parque das Dunas e achou uma maleta : receba R$ 20.000','m',20000],
 ['Foi dar um rolê no NatalShopping com crush : pague R$ 25.000','m',-25000],
 ['Ganhou o concurso DoSol : ganhe R$10.000 de todos os jogadores','all',10000],
 ['Foi no Beco da Lama e perdeu a carteira : perdeu 50.000','m',-50000],
 ['Recebeu herança de parentes dos outros jogadores','all',25000],

 // ========== NOVAS CARTAS DE SORTE ==========
 ['Ganhou o prêmio de melhor torcedor no estádio Arena das Dunas! Receba R$ 60.000.','m',60000],
 ['Sua banda de forró foi contratada para o Carnatal! Receba R$ 90.000.','m',90000],
 ['Vendeu cocadas na Praia de Ponta Negra e lucrou bem! Receba R$ 35.000.','m',35000],
 ['Achou um tesouro enterrado na Fortaleza dos Reis Magos! Receba R$ 150.000.','m',150000],
 ['Seu barco voltou cheio de pescado em Areia Branca! Receba R$ 70.000.','m',70000],
 ['Ganhou um quadro raro num leilão em Galinhos! Receba R$ 110.000.','m',110000],
 ['Foi eleito vereador em Natal e recebeu o salário adiantado! Receba R$ 130.000.','m',130000],
 ['Seu petróleo brotou no quintal em Mossoró! Receba R$ 200.000.','m',200000],
 ['Fez a melhor carne de sol do RN e ganhou o concurso! Receba R$ 45.000.','m',45000],
 ['Turista gringo comprou seu artesanato de rendeira! Receba R$ 55.000.','m',55000],
 ['Ganhou a corrida de jangadas em Pirangi do Norte! Receba R$ 75.000.','m',75000],
 ['Vendeu a casa em Pipa por um bom preço! Receba R$ 180.000.','m',180000],
 ['Seu restaurante em Tibau foi eleito o melhor do estado! Receba R$ 85.000.','m',85000],
 ['Ganhou o bingo beneficente da igreja de Santa Cruz! Receba R$ 30.000.','m',30000],
 ['Sua vaquinha no Agreste deu cria e rendeu lucro! Receba R$ 65.000.','m',65000],
 ['Ganhou o campeonato de surfe em Baía Formosa! Receba R$ 50.000.','m',50000],
 ['Vendeu castanha de caju em grande quantidade! Receba R$ 95.000.','m',95000],
 ['Seu engenho de cana em Ceará-Mirim faturou alto! Receba R$ 125.000.','m',125000],
 ['Achou uma moeda de ouro no Mercado Público de Natal! Receba R$ 140.000.','m',140000],
 ['Ganhou o prêmio de melhor cuscuz do RN! Receba R$ 40.000.','m',40000],
 ['Tirou a sorte grande no bingo do Natal Shopping! Receba R$ 100.000.','m',100000],
 ['Seu canal no YouTube sobre o RN viralizou! Receba R$ 160.000.','m',160000],
 ['Vendeu o carro por mais do que comprou! Receba R$ 70.000.','m',70000],
 ['Recebeu uma indenização inesperada do Banco! Receba R$ 115.000.','m',115000],
 ['Ganhou uma bicicleta numa rifa em Parnamirim! Receba R$ 25.000.','m',25000],
 ['Sua loja em Caicó vendeu tudo no São João! Receba R$ 105.000.','m',105000],
 ['Foi sorteado no consórcio do Banco! Receba R$ 170.000.','m',170000],
 ['Ganhou um prêmio de fotografia com a lua de Natal! Receba R$ 60.000.','m',60000],
 ['Seu filho passou no vestibular da UFRN! Receba R$ 50.000 de bônus.','m',50000],
 ['Encontrou uma mala de dinheiro na Praia dos Artistas! Receba R$ 190.000.','m',190000],
 ['Vendeu mel de engenho em Serra Negra do Norte! Receba R$ 45.000.','m',45000],
 ['Ganhou o concurso de quadrilha junina em Mossoró! Receba R$ 55.000.','m',55000],
 ['Seu jumento ganhou a corrida em São José de Mipibu! Receba R$ 35.000.','m',35000],
 ['Recebeu uma herança de um tio distante em Lisboa! Receba R$ 220.000.','m',220000],
 ['Ganhou o festival de jazz em Pipa! Receba R$ 80.000.','m',80000],
 ['Sua pousada em Tibau do Sul lotou na alta temporada! Receba R$ 150.000.','m',150000],
 ['Achou petróleo na praia de Areia Preta? Brincadeira, mas rendeu R$ 90.000.','m',90000],
 ['Ganhou o prêmio de melhor queijo coalho artesanal! Receba R$ 65.000.','m',65000],
 ['Sua vaquinha leiteira em Lajes produziu recorde! Receba R$ 75.000.','m',75000],
 ['Vendeu ovos de codorna em João Câmara e lucrou! Receba R$ 30.000.','m',30000],
 ['Recebeu um bônus da Caern por economia de água! Receba R$ 40.000.','m',40000],
 ['Ganhou o campeonato de futebol de areia em Ponta Negra! Receba R$ 85.000.','m',85000],
 ['Seu restaurante de camarão em Galinhos faturou alto! Receba R$ 120.000.','m',120000],
 ['Ganhou uma viagem para Fernando de Noronha e revendeu! Receba R$ 100.000.','m',100000],

 // ========== NOVAS CARTAS DE AZAR ==========
 ['O carro quebrou na BR-101 e a oficina cobrou caro! Pague R$ 45.000.','m',-45000],
 ['Foi multado por excesso de velocidade na Av. Salgado Filho! Pague R$ 30.000.','m',-30000],
 ['Seu celular caiu no mar em Maracajaú! Pague R$ 25.000.','m',-25000],
 ['Perdeu a carteira no Carnatal! Pague R$ 20.000.','m',-20000],
 ['Foi assaltado na Praia de Ponta Negra! Pague R$ 35.000.','m',-35000],
 ['O telhado da sua casa voou com o vento em Natal! Pague R$ 80.000.','m',-80000],
 ['Sua conta de luz da Cosern veio altíssima! Pague R$ 40.000.','m',-40000],
 ['Teve que pagar fiança para um amigo preso no Camburão! Pague R$ 60.000.','m',-60000],
 ['A seca no Seridó matou sua plantação! Pague R$ 90.000.','m',-90000],
 ['Sua jangada afundou em Areia Branca! Pague R$ 50.000.','m',-50000],
 ['Foi picado por uma água-viva em Pirangi! Pague R$ 15.000.','m',-15000],
 ['O ar-condicionado quebrou no verão de 40 graus! Pague R$ 30.000.','m',-30000],
 ['Sua moto foi roubada em Mossoró! Pague R$ 45.000.','m',-45000],
 ['Perdeu a aposta no jogo do ABC e pagou caro! Pague R$ 55.000.','m',-55000],
 ['Teve que reformar a casa depois da chuva em Natal! Pague R$ 70.000.','m',-70000],
 ['Sua nota fiscal foi cancelada e você perdeu o valor! Pague R$ 65.000.','m',-65000],
 ['Foi parado na blitz da Lei Seca e pagou multa! Pague R$ 25.000.','m',-25000],
 ['O IPVA do seu carro atrasou e veio com juros! Pague R$ 35.000.','m',-35000],
 ['Foi cobrado por um serviço que não contratou! Pague R$ 20.000.','m',-20000],
 ['A enchente na Ribeira levou seus móveis! Pague R$ 75.000.','m',-75000],
 ['Sua loja em Caicó foi assaltada no São João! Pague R$ 85.000.','m',-85000],
 ['Teve que pagar pensão atrasada do filho! Pague R$ 60.000.','m',-60000],
 ['O pneu do carro furou na estrada e o conserto foi caro! Pague R$ 18.000.','m',-18000],
 ['Foi demitido e teve que pagar as contas do mês! Pague R$ 100.000.','m',-100000],
 ['Sua encomenda dos Correios foi extraviada! Pague R$ 22.000.','m',-22000],
 ['O dentista cobrou caro pelo tratamento! Pague R$ 28.000.','m',-28000],
 ['Foi ao médico e descobriu uma doença rara! Pague R$ 110.000.','m',-110000],
 ['O banco cobrou tarifas indevidas (mas você perdeu a causa)! Pague R$ 15.000.','m',-15000],
 ['Foi multado por pescar em época de defeso! Pague R$ 40.000.','m',-40000],
 ['Seu cavalo fugiu e você teve que pagar pela busca! Pague R$ 32.000.','m',-32000],
 ['A festa de casamento estourou o orçamento! Pague R$ 95.000.','m',-95000],
 ['Seu filho quebrou o vidro do vizinho com a bola! Pague R$ 12.000.','m',-12000],
 ['Foi enganado por um golpe no WhatsApp! Pague R$ 48.000.','m',-48000],
 ['A diarista quebrou sua TV nova! Pague R$ 38.000.','m',-38000],
 ['Foi ao dentista e precisou de implante! Pague R$ 70.000.','m',-70000],
 ['O cachorro comeu o sofá novo! Pague R$ 26.000.','m',-26000],
 ['Seu cartão de crédito foi clonado! Pague R$ 52.000.','m',-52000],
 ['Perdeu o voo para Fernando de Noronha e não teve reembolso! Pague R$ 60.000.','m',-60000],
 ['Foi ao show do artista famoso e o ingresso foi caro! Pague R$ 20.000.','m',-20000],
 ['A tinta do seu carro descascou com o sol do RN! Pague R$ 28.000.','m',-28000],
 ['Sua rede social foi hackeada e você perdeu seguidores (e dinheiro)! Pague R$ 18.000.','m',-18000],
 ['O gás acabou no meio do churrasco e você teve que comprar outro! Pague R$ 10.000.','m',-10000],
 ['Foi ao oftalmologista e precisou de óculos novos! Pague R$ 24.000.','m',-24000],
 ['Um hacker invadiu o sua conta e roubou 50% do seu saldo.','bankrupt'],

 // ========== CARTAS ESPECIAIS (all / each / free / jail / start) ==========
 ['Ganhou o concurso de melhor fantasia no Carnatal! Todos os jogadores lhe pagam R$ 30.000.','all',30000],
 ['Fez aniversário e ganhou presente de todos os jogadores! Receba R$ 25.000 de cada.','all',25000],
 ['Ganhou uma aposta contra todos os jogadores no jogo do América! Receba R$ 40.000 de cada.','all',40000],
 ['Seu time ganhou o clássico e todos os torcedores rivais lhe pagam R$ 20.000.','all',20000],
 ['Vendeu um terreno em Pipa por um preço alto e todos os jogadores querem sua comissão! Receba R$ 35.000 de cada.','all',35000],
 ['Foi eleito o melhor cozinheiro do RN e todos os jogadores pagam R$ 15.000 pelo prato.','all',15000],
 ['Seu som automotivo foi eleito o melhor da cidade e todos pagam R$ 20.000 para ouvir.','all',20000],
 ['Ganhou o bingo da terceira idade e todos os jogadores contribuem com R$ 10.000.','all',10000],
 ['Sua casa foi sorteada no programa de TV e todos os jogadores pagam R$ 45.000 de taxa.','all',45000],
 ['Descobriu uma fonte de água no seu quintal e todos os jogadores pagam R$ 18.000 para usar.','all',18000],
 ['Foi ao médico e o tratamento custou caro! Pague R$ 25.000 a cada jogador (que riu de você).','each',25000],
 ['Fez uma festa junina e gastou demais! Pague R$ 30.000 a cada jogador.','each',30000],
 ['Perdeu uma aposta para todos os jogadores no jogo do ABC! Pague R$ 20.000 a cada.','each',20000],
 ['Sua empresa faliu e você deve salários! Pague R$ 35.000 a cada jogador.','each',35000],
 ['Comprou uma rodada de cerveja para todos no bar do Beco da Lama! Pague R$ 15.000 a cada.','each',15000],
 ['Foi ao casamento do amigo e o presente foi caro! Pague R$ 12.000 a cada jogador.','each',12000],
 ['Sua vaquinha de leite secou e você deve a todos os jogadores! Pague R$ 18.000 a cada.','each',18000],
 ['Habeas Corpus! Guarde esta carta para sair da prisão.','free'],
 ['Mandado de soltura! Use quando for preso para sair imediatamente.','free'],
 ['Advogado conseguiu sua liberdade! Guarde esta carta para sair da prisão.','free'],
 ['Fiscalização da Receita Federal! Vá direto para a prisão.','jail'],
 ['A polícia te pegou com contrabando em Macau! Vá direto para a prisão.','jail'],
 ['Foi pego dirigindo sem CNH! Vá direto para a prisão.','jail'],
 ['Foi acusado de fraude no Banco e vai preso! Vá direto para a prisão.','jail'],
 ['Avance até o Início e receba seu salário.','start'],
 ['Volte ao Início para buscar seu pagamento atrasado! Receba o salário.','start'],
 ['Seu contracheque chegou! Avance ao Início e receba R$ 200.000.','start']
];

// ===== BÔNUS (verde) x ÔNUS (vermelho) =====
function classificaCarta(tipo, v) {
  if (tipo === 'm') return v > 0 ? 'bonus' : 'onus';
  if (['all', 'free', 'start'].includes(tipo)) return 'bonus';
  return 'onus'; // each, jail, bankrupt
}
const TEMA_CARTA = {
  bonus: { icone: '🍀', rotulo: 'BÔNUS', titulo: '🎴 FORTUNA? <small>🍀 BÔNUS</small>' },
  onus:  { icone: '💸', rotulo: 'ÔNUS',  titulo: '🎴 FORTUNA? <small>💸 ÔNUS</small>' }
};

let AC; let MODO = 'ia', NOME = '';
// ===== PRISÃO =====
const FIANCA = 200000;      // fiança na 1ª rodada presa
const FIANCA_2 = 50000;     // fiança na 2ª rodada presa
const FIANCA_VISITA = 5000; // casa PRISÃO (visita): paga R$ 5.000 para sair, senão perde 1 rodada
// jail: 3 = parou na casa Prisão · 2 = Camburão/carta (1ª rodada) · 1 = Camburão/carta (2ª rodada)
const fiancaDe = p => p.jail === 3 ? FIANCA_VISITA : (p.jail === 2 ? FIANCA : FIANCA_2);

// ===== EMPRESAS (cartas pretas) =====
// quem tem TODAS as empresas cobra o dobro: R$ 160.000 × dados (em vez de R$ 80.000)
const temTodasEmpresas = dono => dono >= 0 && T.every((c,i) => c.t !== 'c' || G.own[i] === dono);
// aluguel de UMA empresa (× dados): valor próprio dela, ou R$ 200.000 se o dono tem TODAS
const ALUGUEL_MONOPOLIO_EMPRESAS = 200000;
const multEmpresa = (dono, c) => temTodasEmpresas(dono) ? ALUGUEL_MONOPOLIO_EMPRESAS : ((c && c.a) || 80000);

// ===== CAMPO DE DINHEIRO (formata 10000 → 10.000 enquanto digita) =====
function formatarCampoDinheiro(el){
  const neg = el.value.trim().startsWith('-');
  const dig = el.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  el.value = (neg ? '-' : '') + (dig ? Number(dig).toLocaleString('pt-BR') : '');
}
const lerDinheiro = v => {
  const n = parseInt(String(v || '').replace(/[^\d-]/g, ''), 10);
  return isNaN(n) ? 0 : n;
};
async function prenderLocal(p, motivo){
  p.pos = 10; p.jail = 2;
  addLog(`🚓 ${p.name} foi preso! ${motivo} (Fiança: ${R(FIANCA)} na 1ª rodada, ${R(FIANCA_2)} na 2ª)`);
  ui();
  await avisoLocal('preso', p);
  await ask(`🚓 ${esc(p.name)} foi preso!`,
    `${motivo}<br><br>Para sair: pagar fiança de <b>${R(FIANCA)}</b> na 1ª rodada (ou <b>${R(FIANCA_2)}</b> na 2ª) ou usar uma carta de <b>Habeas Corpus</b>.`, ['OK']);
}

// IA: depois de rolar, constrói casas/hotéis nos grupos completos se tiver dinheiro
async function iaConstruir(p){
  const me = G.cur;
  const RESERVA = 150000;               // caixa mínimo que a IA mantém
  let construiu = 0;
  for(let guarda = 0; guarda < 20; guarda++){
    const nivel = i => (G.hotel[i] || 0) * 5 + G.casas[i];
    const candidatas = T.map((c,i)=>i).filter(i => {
      const c = T[i];
      if(c.t !== 'p' || G.own[i] !== me || G.mort[i]) return false;
      const grupo = T.map((x,k)=>k).filter(k => T[k].t==='p' && T[k].g===c.g);
      if(!grupo.every(k => G.own[k] === me && !G.mort[k])) return false;      // grupo completo e sem hipoteca
      const min = Math.min(...grupo.map(nivel));
      if(nivel(i) > min) return false;                                         // construção uniforme
      return p.money - CUSTO_CASA[c.g] >= RESERVA;
    });
    if(!candidatas.length) break;
    candidatas.sort((a,b) => CUSTO_CASA[T[b].g] - CUSTO_CASA[T[a].g]);        // prioriza grupos mais caros (aluguel maior)
    const pos = candidatas[0], custo = CUSTO_CASA[T[pos].g];
    p.money -= custo; totalGasto[p.name] += custo;
    let virouHotel = false;
    if(G.casas[pos] < 4) G.casas[pos]++; else { G.casas[pos] = 0; G.hotel[pos] = (G.hotel[pos] || 0) + 1; virouHotel = true; }
    addLog(`🏠 ${p.name} construiu ${virouHotel ? 'um hotel' : 'uma casa'} em ${T[pos].n} (${R(custo)})`);
    tocar('compra');
    construiu++;
    ui();
    await sleep(600);
  }
  return construiu;
}

let G = {p:[], own:[], mort:[], casas:[], hotel:[], cur:0, roll:0, rolled:false, busy:false, duplas:0, historico:[]};
let totalGasto = {}; let totalGanho = {};

function modo(m){
  NOME = $('#nome').value.trim() || 'Jogador';
  if($('#nome').value.trim()) store.set('nomeJogador', $('#nome').value.trim()); // 💾 lembra o nome
  if(m === 'online'){ MODO = 'online'; $('#s1').hidden = true; $('#modalOnline').hidden = false; mostrarOpcoes(); return; }
  MODO=m; $('#s1').hidden=true; $('#s2').hidden=false;
  $('#qtd').innerHTML=[2,3,4,5,6,7,8].map(n=>`<option>${n}</option>`).join('');
  montaLinhas();
}

function voltarInicio() {
  $('#s1').hidden = false;
  $('#s2').hidden = true;
  MODO = 'ia';
}

function fecharModalOnline() { $('#modalOnline').hidden = true; $('#s1').hidden = false; MODO = 'ia'; }
function mostrarOpcoes() { 
    $('#telaOpcoesOnline').hidden = false; 
    $('#telaEntrarSala').hidden = true; 
    socket.emit('pedirSalas'); // <-- ADICIONE ISSO AQUI
}
function mostrarEntrarSala() { $('#telaOpcoesOnline').hidden = true; $('#telaEntrarSala').hidden = false; $('#inputCodigoSala').value = ''; $('#inputCodigoSala').focus(); }
function mostrarCriarSala() { $('#modalOnline').hidden = true; socket.emit('criarSala', { nome: NOME, pid: PID }); }
function confirmarEntrarSala() { const c = $('#inputCodigoSala').value.trim().toUpperCase(); if(c.length<4) return alert('Código inválido'); $('#modalOnline').hidden = true; socket.emit('entrarSala', { codigo: c, nome: NOME, pid: PID }); }

function montaLinhas(){
  const n=+$('#qtd').value; let h='';
  for(let i=0;i<n;i++){
    const ia = MODO==='ia' && i>0;
    const nomePadrao = MODO==='ia' ? (i===0?NOME:'Potiguar0'+(83+i)) : (i===0?NOME:'Jogador '+(i+1));
    h+=`<div class="lin">
          <input value="${nomePadrao}" ${ia?'disabled':''} style="flex:2; margin-bottom:0;">
          <select onchange="atualizaCoresLocais()" style="flex:1; margin-bottom:0;">${CORES.map((c,j)=>`<option value="${c[1]}" ${j===i?'selected':''}>${c[0]}</option>`).join('')}</select>
        </div>`;
  }
  $('#linhas').innerHTML=h;
  atualizaCoresLocais();
}

// cada jogador só vê as cores que os outros ainda não escolheram
function atualizaCoresLocais(){
  const sels = [...document.querySelectorAll('.lin select')];
  const usadas = sels.map(s => s.value);
  sels.forEach(s => [...s.options].forEach(o => {
    const ocupada = o.value !== s.value && usadas.includes(o.value);
    o.disabled = ocupada; // no iPhone a opção aparece apagada
    o.hidden = ocupada;   // no Chrome/Android ela some da lista
  }));
}

function iniciar(){
  AC = AC || new (window.AudioContext||window.webkitAudioContext)();
  const lin=[...document.querySelectorAll('.lin')];
  const cores=lin.map(l=>l.querySelector('select').value);
  if(new Set(cores).size<cores.length) return alert('Escolha cores diferentes!');
  G.p = lin.map((l,i)=>({name:l.querySelector('input').value||'J'+(i+1), cor:cores[i], money:2560000, pos:0, jail:0, free:0, ferias:0, ai:(MODO==='ia'&&i>0), out:false}));
  G.own=Array(40).fill(-1); G.mort=Array(40).fill(false); G.casas=Array(40).fill(0); G.hotel=Array(40).fill(0); G.cur=0; G.duplas=0;
  G.historico = [];
  G.p.forEach(p => { totalGasto[p.name] = 0; totalGanho[p.name] = 0; });
  
  $('#setup').hidden=true; $('#s2').hidden=true; $('#jogo').hidden=false; 
 
   // 🟢 AQUI: Mostra o botão de ranking
  document.getElementById('btnRankingFlutuante').hidden = false;
  document.getElementById('modalRanking').hidden = false;

  montaTabuleiro(); 
  turno(); 
}

function montaTabuleiro(){
  $('#board').innerHTML = ''; 
  const centro = document.createElement('div'); centro.className = 'centro';
   centro.innerHTML = `
  <div class="logo"><img src="/logo-birn.png" alt="Banco Imobiliário do RN"></div>
    <div id="dados" aria-live="polite">🎲 🎲</div>
    <div id="botoes">
      <button id="bRoll"  onclick="rolar()">🎲 Rolar dados</button>
      <button id="bMort"  onclick="hipotecas()">🏦 Hipotecar</button>
      <button id="bTrade" onclick="negociar()">🤝 Negociar</button>
      <button id="bBuild" onclick="construir()">🏠 Construir</button>
      <button id="bEnd"   onclick="fim()">⏭ Encerrar vez</button>
    </div>
    <div id="timerTurno" style="position:relative;z-index:1;flex:0 0 auto;font-size:2.4cqw;font-weight:bold;color:#f2c500;text-shadow:0 0 1cqw #000;display:none"></div>`;
  $('#board').appendChild(centro);

  // 🖼️ Se a logo não carregar (ex.: arquivo ausente no servidor), mostra o título em texto
  const imgLogo = centro.querySelector('.logo img');
  if (imgLogo) imgLogo.addEventListener('error', () => {
    const box = imgLogo.parentElement;
    box.innerHTML = '<div class="logo-texto">BANCO<br>IMOBILIÁRIO<br><span>DO RN</span></div>';
  }, { once: true });

  T.forEach((c,i)=>{
    const d=document.createElement('div'); d.className='cell'+(c.img?' img':'')+(c.t==='s'?' s':'');
    d.tabIndex=0; d.setAttribute('role','button'); d.onclick=()=>cardCasa(i); d.onkeydown=e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); cardCasa(i); } };

    d.id='c'+i; 
    d.setAttribute('aria-label', c.n + (c.p ? ','+R(c.p) : '')); 
    const [r,k]=XY(i); 
    d.style.gridRow=r+1; 
    d.style.gridColumn=k+1;
    if(c.img) d.style.backgroundImage=`url(img/${c.img}.png)`;
    
    let label = c.n;
    if(c.t==='rf') label = `<span style="font-size:1.5em">💸</span><br>Receita<br><span style="font-size:0.8em">-R$ 200.000</span>`;
    else if(c.t==='re') label = `<span style="font-size:1.5em">💰</span><br>Restituição<br><span style="font-size:0.8em">+R$ 150.000</span>`;
    else if(c.t==='p') label = `${c.n}<br><span style="font-size:0.8em">${R(c.p)}</span>`;

    d.innerHTML=(c.g?`<i class="band" style="background:${COR[c.g]}">${GRUPO_NUM[c.g]||''}</i>`:'')+`<b>${label}</b><em class="own"></em><div class="pw"></div><div class="houses"></div>`;
    $('#board').append(d);
  });
}

// ♿ CARD GRANDE DA CASA (clique ou Enter/Espaço numa casa do tabuleiro)
function cardCasa(i){
  if(!$('#modal').hidden) return;           // não abre por cima de outra janela
  const c = T[i];
  const dono = G.own[i] >= 0 ? G.p[G.own[i]] : null;
  let corpo = '';
  if(c.t==='p'){
    const nomes = ['Sem casas','1 casa','2 casas','3 casas','4 casas','🏨 Hotel'];
    const nHot = G.hotel[i] || 0;
    const atual = nHot ? 5 : G.casas[i];
    corpo = `<p style="font-size:1.15em;margin:4px 0">Grupo <b>${GRUPO_NUM[c.g]}</b> · Preço: <b>${R(c.p)}</b></p>
      <p style="margin:4px 0">Dono: <b>${dono ? esc(dono.name) : 'Banco (à venda)'}</b>${G.mort[i] ? ' · <b>hipotecada</b>' : ''}</p>
      <p style="margin:4px 0">Custo de cada casa: <b>${R(CUSTO_CASA[c.g])}</b></p>
      <div style="text-align:left;margin-top:8px"><b>Aluguel:</b>` +
      nomes.map((n,k)=>`<div style="display:flex;justify-content:space-between;padding:2px 6px;${k===atual?'background:#ffe36b;font-weight:800;':''}"><span>${n}</span><span>${R(aluguelProp(c, k===5?0:k, k===5?1:0))}</span></div>`).join('') +
      `</div>` + (nHot ? `<p style="margin:8px 0 0">🏨 <b>${nHot} hotel${nHot>1?'éis':''}</b>${G.casas[i]>0?` + ${G.casas[i]} casa${G.casas[i]>1?'s':''}`:''} · Aluguel atual: <b>${R(aluguelProp(c, G.casas[i], nHot))}</b></p>` : '') +
      `<p style="margin:8px 0 0">Hipoteca: <b>${R(c.p/2)}</b> · Resgate: <b>${R(c.p*.55)}</b></p>`;
  } else if(c.t==='c'){
    corpo = `<p style="font-size:1.15em;margin:4px 0">Empresa · Preço: <b>${R(c.p)}</b></p>
      <p style="margin:4px 0">Dono: <b>${dono ? esc(dono.name) : 'Banco (à venda)'}</b>${G.mort[i] ? ' · <b>hipotecada</b>' : ''}</p>
      <p style="margin:4px 0">Aluguel: <b>${R(multEmpresa(G.own[i], c))} × valor dos dados</b></p>
      <p style="margin:4px 0;font-size:.9em">Com <b>todas as empresas</b> do mesmo dono, cada empresa passa a cobrar <b>${R(ALUGUEL_MONOPOLIO_EMPRESAS)} × dados</b>.</p>`;
  } else {
    const txt = {
      in:'Ao passar ou parar aqui, você recebe <b>R$ 200.000</b> de salário.',
      pr:'Quem para aqui <b>perde 1 rodada</b> sem jogar, ou paga <b>R$ 5.000</b> para sair (ou usa um Habeas Corpus). Quem é preso fica aqui.',
      ca:'Quem cai aqui vai preso por <b>2 rodadas</b>. Fiança: <b>R$ 200.000</b> na 1ª rodada e <b>R$ 50.000</b> na 2ª, ou use um Habeas Corpus.',
      fe:'Você fica <b>2 rodadas</b> sem jogar.',
      s:'Sorteia uma carta de Fortuna: pode dar ou tirar dinheiro, prender, ou ser a Carta do Hacker.',
      rf:'Você paga <b>R$ 200.000</b> de imposto.',
      re:'Você recebe <b>R$ 150.000</b> de restituição.'
    }[c.t] || '';
    corpo = `<p style="font-size:1.1em">${txt}</p>`;
  }
  ask(c.n, corpo, ['Fechar']);
}

const patrimonio = (p,idx) => p.money + T.reduce((s,c,i)=>s+(G.own[i]===idx?(G.mort[i]?c.p/2:c.p):0),0);

// 🧾 NOTA FISCAL DE PROPRIEDADES (clique no nome do jogador no ranking)
function notaFiscal(idx){
  const modal = $('#modal');
  if(!modal.hidden) return;                 // não abre por cima de outra janela
  const p = G.p[idx]; if(!p) return;
  modal.style.zIndex = 30;                  // fica por cima do ranking mobile

  const itens = [];
  T.forEach((c,i)=>{ if(G.own[i]===idx) itens.push({c,i}); });

  let totalProps = 0;
  const linhas = itens.map(({c,i})=>{
    const hip = !!G.mort[i];
    const valor = hip ? c.p/2 : c.p;
    totalProps += valor;
    const cor = c.g ? COR[c.g] : '#555';
    let extra = '';
    if(c.t==='p'){
      const h = G.hotel[i] || 0;
      if(h) extra = (h > 1 ? `🏨 ${h} hotéis` : '🏨 Hotel') + (G.casas[i]>0 ? ` + ${'🏠'.repeat(G.casas[i])}` : '');
      else if(G.casas[i]>0) extra = '🏠'.repeat(G.casas[i]) + ` ${G.casas[i]} casa${G.casas[i]>1?'s':''}`;
    } else if(c.t==='c') extra = 'Empresa';
    if(hip) extra += (extra?' · ':'') + 'hipotecada';
    return `<div style="margin:5px 0;">
      <div style="display:flex;justify-content:space-between;gap:8px;">
        <span><i style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${cor};margin-right:5px;"></i>${esc(c.n)}</span>
        <b style="white-space:nowrap;">${R(valor)}</b>
      </div>
      ${extra?`<div style="font-size:11px;color:#667;margin-left:14px;">${extra}</div>`:''}
    </div>`;
  }).join('');

  const tr = '<div style="border-top:1px dashed #10244d;margin:8px 0;"></div>';
  const corpo = `
    <div style="font-family:'Courier New',monospace;text-align:left;font-size:13px;color:#10244d;background:#fffef6;padding:10px 12px;border-radius:4px;box-shadow:inset 0 0 0 1px #0001;">
      <div style="text-align:center;font-weight:800;letter-spacing:1px;">BANCO IMOBILIÁRIO DO RN</div>
      <div style="text-align:center;font-size:11px;">CUPOM NÃO FISCAL · ${new Date().toLocaleDateString('pt-BR')}</div>
      ${tr}
      <div>JOGADOR: <b style="color:${p.cor}">${esc(p.name)}</b></div>
      ${tr}
      <div style="display:flex;justify-content:space-between;font-weight:800;"><span>PROPRIEDADE</span><span>VALOR</span></div>
      <div style="max-height:34vh;overflow:auto;">
        ${linhas || '<div style="text-align:center;padding:10px 0;color:#667;">Nenhuma propriedade</div>'}
      </div>
      ${tr}
      <div style="display:flex;justify-content:space-between;"><span>Itens (${itens.length})</span><span>${R(totalProps)}</span></div>
      <div style="display:flex;justify-content:space-between;"><span>Saldo em caixa</span><span>${R(p.money)}</span></div>
      ${tr}
      <div style="display:flex;justify-content:space-between;font-weight:800;font-size:15px;"><span>PATRIMÔNIO</span><span>${R(p.money + totalProps)}</span></div>
      <div style="text-align:center;font-size:11px;margin-top:8px;">*** OBRIGADO PELA PREFERÊNCIA ***</div>
    </div>`;
  ask('🧾 NOTA FISCAL', corpo, ['Fechar']);
}

function ui(){
  document.querySelectorAll('.pw').forEach(e=>e.innerHTML='');
  G.p.forEach((p,i)=>{ if(!p.out) $('#c'+p.pos+' .pw').innerHTML+=`<span class="pawn" title="${esc(p.name)}" style="background:${p.cor}"><span class="pn">${i+1}</span></span>`; });
  
  T.forEach((c,i)=>{ 
    const e=$('#c'+i); if(!e) return; 
    e.classList.toggle('hip',!!G.mort[i]);
    const d=G.own[i]>=0?G.p[G.own[i]]:null, o=e.querySelector('.own');
    o.style.background=d?d.cor:'none'; o.textContent=d?'● '+d.name.slice(0,10):'';
    e.style.boxShadow=d?`inset 0 0 0 .5cqw ${d.cor}`:'none';
    
    const hDiv = e.querySelector('.houses');
    if (hDiv) {
      hDiv.innerHTML = '';
      const h = G.hotel[i] || 0;
      if (h) hDiv.innerHTML = (h > 1 ? `🏨×${h}` : '🏨') + (G.casas[i] > 0 ? '🏠'.repeat(G.casas[i]) : '');
      else if (G.casas[i] > 0) hDiv.innerHTML = '🏠'.repeat(G.casas[i]);
    }
  });

  // 💰 destaque quando o saldo muda (verde = subiu, vermelho = desceu)
  window.__saldoAnt = window.__saldoAnt || {};
  const flashSaldo = (i, m) => { const a = window.__saldoAnt[i]; window.__saldoAnt[i] = m; return (a === undefined || a === m) ? '' : (m > a ? ' sobe' : ' desce'); };

  $('#rank').innerHTML=G.p.map((p,i)=>({p,i,v:patrimonio(p,i)})).sort((a,b)=>b.v-a.v)
    .map((o,k)=>`
      <div class="rk ${o.i===G.cur?'vez':''} ${o.p.out?'out':''}">
        <span class="pos">${['🥇','🥈','🥉'][k]||k+1}</span>
        <i class="dot" style="background:${o.p.cor}">${o.i+1}</i>
        <div class="inf">
            <b role="button" tabindex="0" title="Ver propriedades" style="cursor:pointer;text-decoration:underline dotted;" onclick="notaFiscal(${o.i})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();notaFiscal(${o.i});}">${o.p.name}${o.p.free?' 🔑':''}${o.p.jail?' 🔒':''}${o.p.ferias?' 🏖️':''}${o.p.offline?' 🔌':''}${o.i===G.cur?' ◄':''}</b>
            <small style="color:#ffb74d">▼ Perdas: ${R(perdasDe(o.p))}</small>
            <small style="color:#56B4E9">▲ Ganhos: ${R(ganhosDe(o.p))}</small>
        </div>
        <div class="tot"><span class="saldo${o.p.money<0?' neg':''}${flashSaldo(o.i,o.p.money)}">💰 ${R(o.p.money)}</span><small>Patrimônio: ${R(o.v)}</small></div>
      </div>`).join('');

  // Atualiza o histórico
    $('#log').innerHTML = G.historico.slice(0, 30).map(t => {
    const jogador = G.p.find(x => t.includes(x.name));
    let cor = jogador ? jogador.cor : '#00e5ff';
    let classe = '';
    if (t.startsWith('🍀'))      { cor = '#43c04a'; classe = ' lg-bonus'; }
    else if (t.startsWith('💸')) { cor = '#ff5252'; classe = ' lg-onus'; }
    return `<div class="lg${classe}" style="border-color:${cor}">${t}</div>`;
  }).join('');
      
  
  let h;
  if (MODO === 'online') {
    h = G.p.length > 0 && G.p[G.cur].id === socket.id && !G.busy;
  } else {
    h = !G.p[G.cur].ai && !G.busy;
  }

    $('#bRoll').disabled = !(h && (!G.rolled || G.duplas>0));
  $('#bEnd').disabled = !(h && G.rolled && G.duplas===0);
  $('#bMort').disabled = !h; $('#bTrade').disabled = !h; $('#bBuild').disabled = !h;

  // ♿ Atualiza o ranking mobile (se a função já estiver carregada)
  if (typeof atualizarRankingMobile === 'function') atualizarRankingMobile();
}

// ===== ANIMAÇÃO DE COMPRA =====
function animarCompra(pos, corJogador) {
  const el = document.getElementById('c' + pos);
  if (!el) return;

  // Define a cor do jogador como a cor do brilho
  el.style.setProperty('--cor-brilho', corJogador);

  // Adiciona a classe que dispara a animação
  el.classList.add('comprada');

  // Toca um som de "moeda" ou "compra" (se você tiver)
  if (typeof tocar === 'function') {
    try { tocar('compra'); } catch (e) {}
  }

  // Remove a classe após 1 segundo (para poder ser animada de novo no futuro)
  setTimeout(() => {
    el.classList.remove('comprada');
    // Limpa a variável da cor para não afetar outras animações
    el.style.removeProperty('--cor-brilho');
  }, 1100);
}

// ===== RANKING MOBILE (BOTTOM SHEET) =====
function abrirRanking(){
  document.getElementById('modalRanking').classList.add('aberto');
  document.body.style.overflow = 'hidden';
}
function fecharRanking(){
  document.getElementById('modalRanking').classList.remove('aberto');
  document.body.style.overflow = '';
}

function atualizarRankingMobile(){
  const el = document.getElementById('rankMobile');
  if (!el) return;

  // Mesma lógica do ranking da aside
  el.innerHTML = G.p.map((p,i)=>({p,i,v:patrimonio(p,i)}))
    .sort((a,b)=>b.v-a.v)
    .map((o,k)=>`
      <div class="rk ${o.i===G.cur?'vez':''} ${o.p.out?'out':''}">
        <span class="pos">${['🥇','🥈','🥉'][k]||k+1}</span>
        <i class="dot" style="background:${o.p.cor}">${o.i+1}</i>
        <div class="inf">
          <b role="button" tabindex="0" title="Ver propriedades" style="cursor:pointer;text-decoration:underline dotted;" onclick="notaFiscal(${o.i})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();notaFiscal(${o.i});}">${o.p.name}${o.p.free?' 🔑':''}${o.p.jail?' 🔒':''}${o.p.ferias?' 🏖️':''}${o.p.offline?' 🔌':''}${o.i===G.cur?' ◄':''}</b>
          <small style="color:#ffb74d">▼ Perdas: ${R(perdasDe(o.p))}</small>
          <small style="color:#56B4E9">▲ Ganhos: ${R(ganhosDe(o.p))}</small>
        </div>
        <div class="tot">
          <span class="saldo${o.p.money<0?' neg':''}">💰 ${R(o.p.money)}</span>
          <small>Patrimônio: ${R(o.v)}</small>
        </div>
      </div>`).join('');

  // Histórico
  const log = document.getElementById('logMobile');
  if (log) {
    log.innerHTML = G.historico.slice(0, 40).map(t => {
      const jogador = G.p.find(x => t.includes(x.name));
      let cor = jogador ? jogador.cor : '#00e5ff';
      let classe = '';
      if (t.startsWith('🍀'))      { cor = '#43c04a'; classe = ' lg-bonus'; }
      else if (t.startsWith('💸')) { cor = '#ff5252'; classe = ' lg-onus'; }
      return `<div class="lg${classe}" style="border-color:${cor}">${t}</div>`;
    }).join('');
  }

  // Badge com número de jogadores vivos
  const badge = document.getElementById('badgeVivos');
  if (badge) badge.textContent = G.p.filter(x=>!x.out).length;
}


function addLog(txt) { 
  G.historico.unshift(txt); 
  ui(); 
}

// 🏦 propriedade hipotecada e não resgatada até a vez seguinte do dono volta ao banco (à venda)
async function liberarHipotecadasLocal(idx){
  const nomes = [];
  T.forEach((c,i) => {
    if(G.own[i]===idx && G.mort[i]){
      G.own[i] = -1; G.mort[i] = false; G.casas[i] = 0; G.hotel[i] = 0;
      nomes.push(c.n);
    }
  });
  if(!nomes.length) return;
  const p = G.p[idx];
  addLog(`🏦 ${p.name} não resgatou: ${nomes.join(', ')} voltou ao banco e está à venda.`);
  ui();
  await aviso('🏦', `${esc(p.name)} perdeu propriedades`, `${nomes.map(esc).join(', ')} voltou ao banco`, '#d62d2d', 3000);
}

// 💾 salva a partida (IA / Multiplayer local) no começo de cada vez, para poder voltar depois do F5
function salvarJogoOffline(){
  if(MODO === 'online') return;
  try {
    store.set('jogoOffline', JSON.stringify({ MODO, NOME, G, totalGasto, totalGanho, quando: Date.now() }));
  } catch(e) {}
}
const limparJogoOffline = () => store.del('jogoOffline');

async function turno(){
  const p=G.p[G.cur]; G.rolled=false; G.busy=true; G.duplas=0;
  salvarJogoOffline();
  await liberarHipotecadasLocal(G.cur);
  ui();

  if(p.ferias){ p.ferias--; addLog(`${p.name} está de férias.`); return fim(true); }

  if(p.jail){
    const temHabeas = p.free > 0;
    const valorFianca = fiancaDe(p);           // 200k na 1ª rodada, 50k na 2ª
    const podeFianca = p.money >= valorFianca;
    let escolha;

    if(p.ai){
      if(temHabeas) escolha = 'habeas';
      else if(p.jail !== 2 && podeFianca) escolha = 'fianca';
      else if(p.money - valorFianca >= 400000) escolha = 'fianca';
      else escolha = 'ficar';
    } else {
      const botoes = [], acoes = [];
      if(temHabeas){ botoes.push(`🔑 Usar Habeas Corpus (${p.free})`); acoes.push('habeas'); }
      if(podeFianca){ botoes.push(`💰 Pagar fiança (${R(valorFianca)})`); acoes.push('fianca'); }
      if(p.jail === 2 || p.jail === 3 || !podeFianca){ botoes.push(p.jail === 3 ? '⏭ Ficar (perder a vez)' : '🔒 Ficar preso'); acoes.push('ficar'); }
      const r = await ask(`🔒 ${esc(p.name)} está preso`,
        `Saldo: <b>${R(p.money)}</b><br>${p.jail===3 ? 'Saída da Prisão' : `Fiança (${p.jail===2 ? '1ª' : '2ª'} rodada)`}: <b>${R(valorFianca)}</b>${podeFianca ? '' : ' <small>(saldo insuficiente)</small>'}<br>` +
        `Habeas Corpus: <b>${p.free}</b><br><small>${p.jail===3 ? 'Se ficar, perde esta vez e depois joga normalmente.' : (p.jail===2 ? `Se ficar, perde esta vez. Na próxima a fiança cai para ${R(FIANCA_2)}.` : 'Última rodada presa: pague a fiança e jogue normalmente.')}</small>`,
        botoes);
      escolha = acoes[r];
    }

    if(escolha === 'habeas'){
      p.free--; p.jail = 0;
      addLog(`🔑 ${p.name} usou o Habeas Corpus e saiu da prisão.`);
      ui(); tocar('carta');
      await aviso('🔑', `${esc(p.name)} usou o Habeas Corpus`, 'Saiu da prisão.', '#43a047');
    } else if(escolha === 'fianca'){
      pay(p, valorFianca); totalGasto[p.name] += valorFianca; p.jail = 0;
      addLog(`💰 ${p.name} pagou fiança de ${R(valorFianca)} e saiu da prisão.`);
      ui();
      await aviso('💰', `${esc(p.name)} pagou a fiança`, `− ${R(valorFianca)}`, '#43a047');
    } else if(p.jail === 3){
      p.jail = 0;
      addLog(`⏭ ${p.name} ficou uma rodada na Prisão e perdeu a vez.`);
      if(p.ai) await aviso('🚔', `${esc(p.name)} perdeu a vez`, 'Ficou na Prisão.', '#ff9800');
      return fim(true);
    } else if(p.jail === 2){
      p.jail = 1;
      addLog(`🔒 ${p.name} ficou preso e perdeu a vez.`);
      if(p.ai) await aviso('🔒', `${esc(p.name)} continua preso`, 'Perdeu a vez.', '#d62d2d');
      return fim(true);
    } else {
      pay(p, FIANCA_2); totalGasto[p.name] += FIANCA_2; p.jail = 0;
      addLog(`🔓 ${p.name} pagou fiança de ${R(FIANCA_2)} e saiu da prisão.`);
    }
  }
  G.busy=false; ui();

  if(p.ai){
      await sleep(800);
      await rolar();
      await sleep(400);
      if(!p.out) await iaNegociar(p);    // 🤝 IA propõe troca para fechar um grupo
      if(!p.out) await iaConstruir(p);   // 🟢 IA constrói se completou grupos e tem dinheiro
      await sleep(500);
      fim();
  } else {
      iniciarTimerOffline(60000); // 60 segundos para o humano rolar
  }
}

async function rolar(){
  if(MODO === 'online') { 
    G.busy = true; 
    ui(); 
    socket.emit('rolarDados', salaAtual);
     return; }
     // 🟢 PARA O TIMER QUANDO O JOGADOR ROLAR OS DADOS
  pararTimerOffline();
  
  G.busy=true; G.rolled=true; ui();
  tocar('dados'); // 🔊
  $('#dados').classList.add('rolando');
  let a,b; for(let i=0;i<8;i++){ a=1+Math.random()*6|0; b=1+Math.random()*6|0; $('#dados').textContent=`${'⚀⚁⚂⚃⚄⚅'[a-1]} ${'⚀⚁⚂⚃⚄⚅'[b-1]}`; await sleep(90); }
  $('#dados').classList.remove('rolando');
  G.roll=a+b; const p=G.p[G.cur]; addLog(`${p.name} tirou ${a}+${b} = ${G.roll}`);
  
  for(let i=0;i<G.roll;i++){ 
      p.pos=(p.pos+1)%40; tocar('passo'); // 🔊
      if(p.pos===0){ p.money+=200000; totalGanho[p.name]+=200000; addLog(`${p.name} passou pelo Início (+200k)`); ui(); await avisoLocal('salario', p, 200000); } 
      ui(); await sleep(160); 
  }
  await land(p); G.busy=false; ui();
}

// IA calcula o limite máximo que ela topa dar de lance
function iaCalculaLimiteLeilao(p, posCasa) {
  const casa = T[posCasa];
  const cor = casa.g;
  
  // Quanto dinheiro a IA tem disponível? (Deixando R$ 150k de reserva para não falir)
  const caixaDisponivel = p.money - 150000;
  if (caixaDisponivel <= 0) return 0; // Não tem dinheiro, desiste

  // Valor base da casa (Preço de tabela)
  let valorBase = casa.p;
  
  // Se a casa for do tipo "empresa" (C), o valor estratégico é menor
  if (casa.t === 'c') {
      valorBase = valorBase * 0.7; 
  } else {
      // Se for propriedade (P), vê se ela já tem as outras do grupo
      const casasDoGrupo = T.filter(c => c.g === cor);
      const qtdQueElaTem = casasDoGrupo.filter(c => G.own[T.indexOf(c)] === G.cur).length;
      
      if (qtdQueElaTem === casasDoGrupo.length - 1) {
          // FALTA SÓ ESSA! Ela pode completar o grupo e construir. Vale MUITO a pena.
          valorBase = valorBase * 1.5; 
      } else if (qtdQueElaTem > 0) {
          // Já tem algumas, vale um pouco mais que o normal
          valorBase = valorBase * 1.2;
      }
  }

  // O limite real é o menor entre: o que ela pode pagar e o valor estratégico
  return Math.min(caixaDisponivel, Math.floor(valorBase));
}


// ===== SISTEMA DE LEILÃO (OFFLINE/IA) =====
async function iniciarLeilao(posCasa, quemIniciou) {
  const casa = T[posCasa];
  const participantes = G.p.filter(x => !x.out && x.money > 0);
  
  if (participantes.length === 0) {
      addLog(`Ninguém tem dinheiro para leiloar ${casa.n}.`);
      return;
  }

  let maiorLance = 0;
  let vencedorIdx = -1;

  await ask('🔨 Leilão Iniciado!', `A propriedade <b>${casa.n}</b> (Preço: ${R(casa.p)}) foi para leilão porque ${G.p[quemIniciou].name} recusou a compra!`);

  // Todos os jogadores ativos podem dar lance
  for (let i = 0; i < G.p.length; i++) {
    const p = G.p[i];
    if (p.out || p.money <= 0) continue;

    let lance = 0;
    
    if (p.ai) {
      // Cérebro da IA
      const limiteIA = iaCalculaLimiteLeilao(p, posCasa);
      
      // A IA dá um lance agressivo, mas nunca acima do limite dela
      if (limiteIA > maiorLance) {
        lance = Math.floor(maiorLance + 20000); // Aumenta de 20 em 20 mil
        if (lance > limiteIA) lance = limiteIA;
        
        // Se o lance ficou menor ou igual ao atual, ela desiste
        if (lance <= maiorLance) lance = 0;
      }
      
      // Simula a IA pensando
      await sleep(600);
      
    } else {
      // Humano: mostra a tela de leilão
      const valorMinimo = maiorLance + 10000;
      const resp = await ask(
        `🔨 Leilão: ${casa.n}`,
        `<p>Preço base: <b>${R(casa.p)}</b></p>
         <p>Maior lance até agora: <b>${maiorLance > 0 ? R(maiorLance) : 'Nenhum'}</b></p>
         <p>Seu saldo: <b>${R(p.money)}</b></p>
         <p>Digite seu lance (mínimo ${R(valorMinimo)}) ou 0 para desistir:</p>
         <input id="valorLance" type="text" inputmode="numeric" value="${valorMinimo.toLocaleString('pt-BR')}" placeholder="Ex.: 50.000" oninput="formatarCampoDinheiro(this)" style="width:100%; padding:8px; border-radius:5px; border:1px solid #ccc; font-size:16px;">
        `,
        ['Dar Lance', 'Desistir']
      );

      if (resp === 0) {
        const inputVal = document.getElementById('valorLance');
        lance = inputVal ? lerDinheiro(inputVal.value) : 0;
      } else {
        lance = 0; // desistiu
      }

      if (lance > p.money) {
          await ask('Erro', 'Você não tem esse dinheiro!');
          lance = 0;
      }
      if (lance > 0 && lance <= maiorLance) {
          await ask('Erro', `Seu lance precisa ser maior que ${R(maiorLance)}.`);
          lance = 0;
      }
    }

    if (lance > maiorLance) {
      maiorLance = lance;
      vencedorIdx = i;
      addLog(`🔨 ${p.name} deu um lance de ${R(lance)} por ${casa.n}.`);
    }
  }

  // Finaliza o leilão
  if (vencedorIdx !== -1 && maiorLance > 0) {
    const vencedor = G.p[vencedorIdx];
    vencedor.money -= maiorLance;
    totalGasto[vencedor.name] += maiorLance;
    G.own[posCasa] = vencedorIdx;
    
    addLog(`🏆 ${vencedor.name} ganhou o leilão de ${casa.n} por ${R(maiorLance)}!`);
    await ask('🏆 Leilão Encerrado', `Parabéns, <b>${vencedor.name}</b>! Você comprou <b>${casa.n}</b> no leilão por <b>${R(maiorLance)}</b>.`);
    animarCompra(posCasa,vencedor.cor);
  } else {
    addLog(`🔨 O leilão de ${casa.n} terminou sem lances. A casa continua com o banco.`);
    await ask('Leilão encerrado', `Ninguém deu lance para <b>${casa.n}</b>. A propriedade volta para o banco.`, ['OK']);
  }
}

async function land(p){
  const i=p.pos, c=T[i], me=G.cur;
  
  if(c.t==='p' || c.t==='c'){
    const o=G.own[i];
    
    if(o<0){
      // Se não tem dinheiro para o valor base, nem entra no leilão
      if(p.money < c.p){ 
          addLog(`${p.name} não tem dinheiro para comprar ${c.n}.`); 
          return; 
      }
      
      let comprou = null;

      if(!p.ai) {
          // 🟢 TIMER DE 30s PARA DECIDIR (Humano)
          iniciarTimerOffline(30000); 
          
          // 🟢 AQUI: Adicionado o 'null, p' no final para mostrar o nome na carta
          const pergunta = ask(c.n, `Preço: ${R(c.p)}`, ['Comprar','Não'], null, p);
          
          const timeout = new Promise(res => {
              const timerCompra = setTimeout(() => {
                  pararTimerOffline();
                  // Fecha o modal forçadamente se o tempo acabar
                  document.getElementById('modal').hidden = true; 
                  res(1); // 1 = "Não comprar"
              }, 30000);
              // Limpa o timeout se o jogador responder antes
              pergunta.then(() => clearTimeout(timerCompra));
          });

          comprou = await Promise.race([pergunta, timeout]);
          pararTimerOffline(); // Garante que o timer suma da tela
      } else {
          // IA decide sozinha (se sobrar mais de 300k, ela compra)
          comprou = (p.money - c.p > 300000) ? 0 : 1;
      }
      
      if(comprou === 0){ 
          // 🟢 O JOGADOR COMPROU
          p.money -= c.p; 
          totalGasto[p.name] += c.p; 
          G.own[i] = me; 
          addLog(`${p.name} comprou ${c.n} por ${R(c.p)}`);
          
          // 🟢 Corrigido: era 'P.cor', agora é 'p.cor'
          animarCompra(i, p.cor);
          
          tocar('compra'); // 🔊
          ui();
      } else {
          // 🟢 O JOGADOR RECUSOU (OU O TEMPO ACABOU) -> INICIA LEILÃO
          await iniciarLeilao(i, me);
      }
      
    } else if(o !== me && !G.mort[i]){
      // 🟢 ALUGUEL
      let v = c.t==='c' ? multEmpresa(o, c)*G.roll : aluguelProp(c, G.casas[i], G.hotel[i]);
      
      pay(p,v,o); 
      tocar('aluguel'); // 🔊

      totalGasto[p.name]+=v; 
      totalGanho[G.p[o].name]+=v;
      addLog(`${p.name} pagou ${R(v)} de aluguel a ${G.p[o].name} (${c.n})`);
      
      // 🟢 AQUI: Adicionado o 'null, p' no final para mostrar o nome na carta
      if(!p.ai) await ask('Aluguel',`Você pagou ${R(v)} a ${G.p[o].name}.`, ['OK'], null, p);
    }
  } 
  else if(c.t==='rf'){ 
      pay(p,200000); 
      totalGasto[p.name]+=200000; 
      addLog(`${p.name} pagou R$ 200k à Receita.`); 
      ui(); 
      await avisoLocal('receita', p, 200000);
  } 
  else if(c.t==='re'){ 
      p.money+=150000; 
      totalGanho[p.name]+=150000; 
      addLog(`${p.name} recebeu R$ 150k de Restituição.`); 
      ui(); 
      await avisoLocal('restituicao', p, 150000);
  } 
  else if(c.t==='ca'){ 
      await prenderLocal(p, 'Caiu no Camburão.');
  } 
  else if(c.t==='s'){ 
      await carta(p); 
  }
  else if(c.t==='pr'){ 
      p.jail = 3; // 🚔 caiu na Prisão: perde 1 rodada ou paga R$ 5.000 para sair
      addLog(`🚔 ${p.name} caiu na Prisão: perde a próxima rodada ou paga ${R(FIANCA_VISITA)} para sair.`); 
      ui(); 
      await avisoLocal('visita', p); 
  }
  else if(c.t==='fe'){ 
      p.ferias = 2; 
      addLog(`${p.name} tirou férias!`); 
      ui(); 
      await avisoLocal('ferias', p); 
  }
}
// CARTA 
async function carta(p){
  const [txt,tipo,v]=CARTAS[Math.random()*CARTAS.length|0];
  const tema = classificaCarta(tipo, v);
  tocar('carta');

  // 🟢 AQUI: Passa o 'p' como dono
  // Contra a IA: carta da IA aparece e some em 5s (sem OK); minha carta mantém o OK
  if (MODO === 'ia' && p.ai) {
    await ask(TEMA_CARTA[tema].titulo, txt, [], tema, p, 5000);
  } else {
    await ask(TEMA_CARTA[tema].titulo, txt, ['OK'], tema, p);
  }

  // 📜 todos veem a carta no histórico
  addLog(`${TEMA_CARTA[tema].icone} ${p.name} tirou ${TEMA_CARTA[tema].rotulo}: ${txt}`);


  if(tipo === 'm'){ p.money += v; if(v>0) totalGanho[p.name]+=v; else totalGasto[p.name]+=Math.abs(v); }
  
  else if(tipo === 'all'){ G.p.filter(x => x!==p && !x.out).forEach(o => { o.money -= v; totalGasto[o.name]+=v; p.money += v; totalGanho[p.name]+=v; }); addLog(`${p.name} recebeu de todos.`); }
  else if(tipo === 'each'){ G.p.filter(x => x!==p && !x.out).forEach(o => { o.money += v; totalGanho[o.name]+=v; p.money -= v; totalGasto[p.name]+=v; }); addLog(`${p.name} pagou a todos.`); }
  else if(tipo === 'jail'){ await prenderLocal(p, 'Foi preso pela fiscalização.'); }
  else if(tipo === 'bankrupt'){
    // perde metade do saldo atual
    const perdido = Math.max(0, Math.floor(p.money/2));
    p.money -= perdido;
    totalGasto[p.name] += perdido;
    addLog(`💥 ${p.name} faliu! Perdeu metade do saldo (${R(perdido)}).`);
    ui();
    await avisoLocal('falencia', p, perdido);

    // Se ficou negativo, oferece vender propriedades ao banco (preço inicial)
    if(p.money < 0){
      const minhasProps = T.map((c,i)=>i).filter(i => G.own[i] === G.cur);

      if(minhasProps.length > 0){
        const valorVenda = minhasProps.reduce((s,i)=> s + T[i].p, 0);

        let r;
        if(p.ai){
          // IA pensa se vale a pena vender para continuar
          r = iaDecideVender(p, minhasProps, valorVenda);
        } else {
          r = await ask('🏚️ Vender propriedades?',
            `Seu saldo está negativo (${R(p.money)}).<br>` +
            `Você tem ${minhasProps.length} propriedade(s) que podem ser vendidas ao banco por <b>${R(valorVenda)}</b> (preço inicial).<br><br>` +
            `Deseja vender tudo ao banco para continuar no jogo?`,
            ['Vender e continuar', 'Não, sair do jogo']);
        }

        if(r === 0){
          minhasProps.forEach(i => {
            p.money += T[i].p;
            totalGanho[p.name] += T[i].p;
            G.own[i] = -1;
            G.mort[i] = false;
            G.casas[i] = 0;
            G.hotel[i] = 0;
          });
          addLog(`🏚️ ${p.name} vendeu ${minhasProps.length} propriedade(s) ao banco por ${R(valorVenda)}.`);
          ui();
          await avisoLocal('salario', p, valorVenda);
        }
      }

      // Se ainda continuar negativo (mesmo após vender ou se recusou), aí sim faliu de verdade
      if(p.money < 0){
        await avisoLocal('faliu', p);
        p.out = true;
        p.money = 0;
        T.forEach((c,i)=>{
          if(G.own[i] === G.cur){
            G.own[i] = -1;
            G.mort[i] = false;
            G.casas[i] = 0;
            G.hotel[i] = 0;
          }
        });
      }
    }
    ui();
  }
  else if(tipo === 'free'){ p.free++; addLog(`🔑 ${p.name} guardou um Habeas Corpus (total: ${p.free}).`); ui(); await aviso('🔑', `${esc(p.name)} ganhou um Habeas Corpus`, 'Vale uma saída da prisão.', '#43a047'); }
  else if(tipo === 'start'){ p.pos = 0; p.money += 200000; totalGanho[p.name] += 200000; addLog(`${p.name} voltou ao Início e recebeu 200k.`); ui(); await avisoLocal('salario', p, 200000); }
  ui();
}

///PAGAR
function pay(p,v,to=null){ p.money-=v; if(to!==null) G.p[to].money+=v; }

// IA decide se vende as propriedades ao banco para continuar no jogo.
// Retorna 0 = "Vender e continuar" | 1 = "Não, sair do jogo"
function iaDecideVender(p, props, valorVenda){
    const saldoAposVenda = p.money + valorVenda;

    // 1) Se mesmo após vender continuar negativo, não adianta vender → sai
    if(saldoAposVenda < 0) return 1;

    // 2) Se vender deixa ela "quase quebrada" (menos de 10% do patrimônio),
    //    a IA prefere sair para não ficar só pagando aluguel
    const patrimonioOriginal = props.reduce((s,i)=> s + T[i].p, 0);
    if(saldoAposVenda < patrimonioOriginal * 0.1) return 1;

    // 3) Caso contrário, vale a pena continuar com o caixa que sobrou
    return 0;
}

///FIM DA RODADA
async function fim(pular){
  if(MODO === 'online') { socket.emit('avancarVez', salaAtual); return; }

  pararTimerOffline(); //para o timer

  G.busy=true; const p=G.p[G.cur];

  if(p.money < 0){
    // 1) Se tem propriedades, pergunta se quer vender ao banco pelo preço inicial
    const minhasProps = T.map((c,i)=>i).filter(i => G.own[i] === G.cur);

    if(minhasProps.length > 0){
      const valorVenda = minhasProps.reduce((s,i)=> s + T[i].p, 0);

      // IA decide sozinha (não abre modal); humano vê o ask()
      let r;
      if(p.ai){
        r = iaDecideVender(p,minhasProps, valorVenda); // IA sempre aceita vender para continuar
      } else {
        r = await ask('🏚️ Vender propriedades?',
          `Seu saldo está negativo (${R(p.money)}).<br>` +
          `Você tem ${minhasProps.length} propriedade(s) que podem ser vendidas ao banco por <b>${R(valorVenda)}</b> (preço inicial).<br><br>` +
          `Deseja vender tudo ao banco para continuar no jogo?`,
          ['Vender e continuar', 'Não, sair do jogo']);
      }

      if(r === 0){
        minhasProps.forEach(i => {
          p.money += T[i].p;
          totalGanho[p.name] += T[i].p;
          G.own[i] = -1;
          G.mort[i] = false;
          G.casas[i] = 0;
          G.hotel[i] = 0;
        });
        addLog(`🏚️ ${p.name} vendeu ${minhasProps.length} propriedade(s) ao banco por ${R(valorVenda)}.`);
        ui();
        await avisoLocal('salario', p, valorVenda);
      }
    }

    // 2) Se mesmo após a venda (ou se recusou) o saldo continuar negativo, aí sim faliu
    if(p.money < 0){
      await avisoLocal('faliu', p);
      p.out = true;
      p.money = 0;
      T.forEach((c,i)=>{
        if(G.own[i] === G.cur){
          G.own[i] = -1;
          G.mort[i] = false;
          G.casas[i] = 0;
          G.hotel[i] = 0;
        }
      });
    }
  }

  const vivos=G.p.filter(x=>!x.out);
  if(vivos.length===1){ ui(); await fimDeJogo(vivos[0].name, MODO==='ia' && !vivos[0].ai, resumoLocal()); return; }
  do{ G.cur=(G.cur+1)%G.p.length; }while(G.p[G.cur].out);
  turno();
}

function hipotecas(){
  const me=G.cur;
  const minhas = T.map((c,i)=>i).filter(i=>G.own[i]===me);
  
  if(minhas.length === 0) return ask('Hipotecar', 'Você não tem propriedades.');

  const lista=()=>{ 
    const h = minhas.map(i=>
      `<div class="r" style="display:flex; justify-content:space-between; margin-bottom:8px;">
        <span>${T[i].n}</span>
        <button onclick="hip(${i})" style="padding:5px 10px; font-size:12px;">${G.mort[i]?'Resgatar '+R(T[i].p*.55):'Hipotecar +'+R(T[i].p/2)}</button>
      </div>`).join('');
    return `<div style="font-size:12px; color:#b71c1c; margin-bottom:8px;">⚠️ Hipotecada e não resgatada até o início da sua próxima vez, a propriedade volta ao banco e fica à venda.</div><div style="max-height:200px; overflow-y:auto;">${h}</div>`; 
  };
  
  window.hip=i=>{ 
      if (MODO === 'online') {
        socket.emit('hipotecarPropriedade', { codigo: salaAtual, pos: i, hipotecar: !G.mort[i] });
        setTimeout(() => { $('#mb').innerHTML = lista(); }, 300);
        return;
      }
      if(G.mort[i]){ if(G.p[me].money<T[i].p*.55) return alert('Sem dinheiro para resgatar'); G.p[me].money-=T[i].p*.55; G.mort[i]=false; addLog(`${G.p[me].name} resgatou ${T[i].n}`); }
      else{ G.mort[i]=true; G.p[me].money+=T[i].p/2; addLog(`${G.p[me].name} hipotecou ${T[i].n}`); } 
      
      $('#mb').innerHTML=lista(); 
      ui(); 
  };
  ask('🏦 Hipotecas',lista(),['Fechar']);
}

function construir(){
  const me = G.cur;
  // true se o jogador tem TODAS as propriedades da mesma cor da casa "pos"
  const completo = pos => T.every((c,i) => c.t!=='p' || c.g!==T[pos].g || G.own[i]===me);
  const minhas = T.map((c,i)=>i).filter(i => T[i].t==='p' && G.own[i]===me);
  if(minhas.length === 0) return ask('Construir', 'Você ainda não tem terrenos.');

  const lista = () => {
    let html = '<p style="font-size:13px; margin:0 0 8px;">Só dá para construir com <b>todas</b> as propriedades da mesma cor.</p><div style="max-height:240px; overflow-y:auto;">';
    minhas.forEach(i => {
      const custo = CUSTO_CASA[T[i].g];
      const nH = G.hotel[i] || 0;
      const estado = (nH ? `🏨×${nH} + ` : '') + `${G.casas[i]}/4 casas`;
      let btn;
      if (G.mort[i]) btn = '<small>Hipotecada</small>';
      else if (!completo(i)) btn = '<small>Faltam as da mesma cor</small>';
      else btn = `<button onclick="fazerConstrucao(${i})" style="padding:5px 10px; font-size:12px;">${G.casas[i]===4?'Hotel':'Casa'} ${R(custo)}</button>`;
      html += `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
                 <span style="text-align:left;">${T[i].n} (${estado})</span>${btn}</div>`;
    });
    return html + '</div>';
  };

  window.fazerConstrucao = pos => {
    if (G.mort[pos] || !completo(pos)) return;
    const custo = CUSTO_CASA[T[pos].g];
    if (G.p[me].money < custo) return alert(`Você não tem ${R(custo)}.`);

    if (MODO === 'online') {
      socket.emit('construir', { codigo: salaAtual, pos });
      setTimeout(() => { $('#mb').innerHTML = lista(); }, 300);
      return;
    }
    G.p[me].money -= custo; totalGasto[G.p[me].name] += custo;
    if (G.casas[pos] < 4) G.casas[pos]++; else { G.casas[pos] = 0; G.hotel[pos] = (G.hotel[pos] || 0) + 1; }
    addLog(`${G.p[me].name} construiu em ${T[pos].n}`);
    $('#mb').innerHTML = lista(); ui();
  };
  ask('🏠 Construir', lista(), ['Fechar']);
}

// ===== 🤖 NEGOCIAÇÃO DA IA (propõe e avalia trocas) =====
const grupoDe = i => T.map((c,k)=>k).filter(k => T[k].t==='p' && T[k].g===T[i].g);
const construida = i => (G.casas[i]||0) > 0 || (G.hotel[i]||0) > 0;

// quanto a casa i vale para o jogador "para" (preço + bônus se ajuda a fechar um grupo)
function iaValor(i, para){
  const c = T[i]; let v = c.p || 0;
  if(c.t === 'p'){
    const gr = grupoDe(i);
    const minhas = gr.filter(k => k!==i && G.own[k]===para).length;
    if(minhas === gr.length-1) v *= 2.2;       // completa o monopólio
    else if(minhas > 0) v *= 1.25;
  } else if(c.t === 'c'){
    const q = T.filter((x,k) => x.t==='c' && k!==i && G.own[k]===para).length;
    v *= 1 + 0.2*q;                            // mais empresas = mais valiosa
  }
  if(G.mort[i]) v *= 0.5;
  return v;
}
// quanto custa para "de" entregar a casa i a "para" (cobra caro se isso dá um monopólio ao rival)
function iaCustoDar(i, de, para){
  let v = iaValor(i, de);
  if(T[i].t === 'p' && grupoDe(i).every(k => k===i || G.own[k]===para)) v *= 2;
  return v;
}
// a IA "ai" aceita? dar/receber = casa (ou -1); dinheiroParaAi > 0: ela recebe, < 0: ela paga
function iaAvaliaTroca(ai, outro, dar, receber, dinheiroParaAi){
  if((dar>=0 && construida(dar)) || (receber>=0 && construida(receber))) return false;
  if(dinheiroParaAi < 0 && G.p[ai].money + dinheiroParaAi < 100000) return false;
  const rec = (receber>=0 ? iaValor(receber, ai) : 0) + Math.max(dinheiroParaAi, 0);
  const ded = (dar>=0 ? iaCustoDar(dar, ai, outro) : 0) + Math.max(-dinheiroParaAi, 0);
  return rec >= ded * 1.08;
}
// a IA procura a casa que falta para fechar um grupo e faz uma oferta generosa (casa + dinheiro)
async function iaNegociar(p){
  const a = G.cur;
  if(p.out) return;
  if(p.negCool > 0){ p.negCool--; return; }       // esperou depois de uma recusa
  const RESERVA = 200000, FATOR = 1.6;
  let melhor = null;
  const grupos = [...new Set(T.filter(c => c.t==='p').map(c => c.g))];
  const protegida = i => T[i].t==='p' && grupoDe(i).filter(k => G.own[k]===a).length >= grupoDe(i).length-1;
  for(const g of grupos){
    const gr = T.map((c,k)=>k).filter(k => T[k].t==='p' && T[k].g===g);
    const faltam = gr.filter(k => G.own[k] !== a);
    if(faltam.length !== 1) continue;
    const x = faltam[0], k = G.own[x];
    if(k < 0 || G.p[k].out || construida(x) || G.mort[x]) continue;   // sem dono: compra normal
    const alvoVal = T[x].p * FATOR;
    const dars = [-1, ...T.map((c,i)=>i).filter(i => G.own[i]===a && i!==x && !construida(i) && !G.mort[i] && !protegida(i)
        && !(T[i].t==='p' && grupoDe(i).every(m => m===i || G.own[m]===k)))];
    dars.forEach(d => {
      const valDar = d >= 0 ? T[d].p : 0;
      const cash = Math.max(0, Math.ceil((alvoVal - valDar) / 1000) * 1000);
      if(p.money - cash < RESERVA) return;
      if(!melhor || cash < melhor.cash || (cash === melhor.cash && d >= 0 && melhor.d < 0)) melhor = {x, k, d, cash};
    });
  }
  if(!melhor) return;
  const {x, k, d, cash} = melhor, o = G.p[k];
  addLog(`🤝 ${p.name} propôs uma negociação a ${o.name}.`);
  ui();
  let ok;
  if(o.ai) ok = iaAvaliaTroca(k, a, x, d, cash);
  else {
    const r = await ask(`🤝 Proposta de ${esc(p.name)}`,
      `<p>${esc(p.name)} quer negociar com você:</p>
       Ele te dá: <b>${d >= 0 ? T[d].n : 'nenhuma propriedade'}</b>${cash ? ` + <b>${R(cash)}</b>` : ''}<br>
       Ele quer: <b>${T[x].n}</b>`,
      ['Aceitar', 'Recusar'], null, p);
    ok = r === 0;
  }
  if(!ok){ p.negCool = 3; addLog(`🤝 ${o.name} recusou a proposta de ${p.name}.`); return; }
  if(d >= 0) G.own[d] = k;
  G.own[x] = a;
  p.money -= cash; o.money += cash;
  totalGasto[p.name] += cash; totalGanho[o.name] += cash;
  addLog(`🤝 Negócio fechado entre ${p.name} e ${o.name}!`);
  ui();
  await aviso('🤝', 'Negócio fechado!', `${esc(p.name)} ficou com ${T[x].n}`, '#43a047');
}

function negociar(){ 
  const me = G.cur;
  const outros = G.p.map((p,i)=>i).filter(i=>i!==me && !G.p[i].out);
  
  if(outros.length === 0) return ask('Negociar', 'Não há outros jogadores para negociar.');

  const props = j => T.map((c,i)=>i).filter(i=>G.own[i]===j).map(i=>`<option value="${i}">${T[i].n} (${R(T[i].p)})</option>`).join('');

  let html = `
    <div style="text-align:left;">
      <p><b>Com quem?</b><br>
      <select id="tj" onchange="atualizaNegociacao()">${outros.map(i=>`<option value="${i}">${G.p[i].name}</option>`).join('')}</select></p>
      
      <p><b>Você dá:</b><br>
      <select id="tm"><option value="-1">(Nenhuma propriedade)</option>${props(me)}</select></p>
      
      <p><b>Você recebe:</b><br>
      <select id="tx"><option value="-1">(Nenhuma propriedade)</option>${props(outros[0])}</select></p>
      
      <p><b>Dinheiro que VOCÊ paga (negativo = você recebe):</b><br>
      <input id="td" type="text" inputmode="numeric" value="0" placeholder="Ex.: 10.000" oninput="formatarCampoDinheiro(this)" style="width:100%;"></p>
    </div>
  `;

  window.atualizaNegociacao = () => {
    const alvo = +$('#tj').value;
    $('#tx').innerHTML = '<option value="-1">(Nenhuma propriedade)</option>' + props(alvo);
  };

  ask('🤝 Negociar', html, ['Propor', 'Cancelar']).then(async (r) => {
    if (r !== 0) return;

    const j = +$('#tj').value;
    const m = +$('#tm').value;
    const x = +$('#tx').value;
    const d = lerDinheiro($('#td').value);

    const dou = (m >= 0 ? T[m].p : 0) + Math.max(d, 0);
    const recebo = (x >= 0 ? T[x].p : 0) + Math.max(-d, 0);
    const o = G.p[j];

    if (MODO === 'online') {
      socket.emit('proporNegociacao', { codigo: salaAtual, jogadorAlvoId: o.id, dar: m, receber: x, dinheiro: d });
      return addLog(`🤝 Proposta enviada para ${o.name}.`);
    }

       if (d > G.p[me].money || -d > o.money) return ask('Erro', 'Negociação cancelada: falta dinheiro.');

    let ok;
    if (o.ai) {
      ok = iaAvaliaTroca(j, me, x, m, d);   // IA avalia pelo valor real (grupos, monopólio, dinheiro)
    } else {
      // jogador humano: pergunta para ele antes de fechar
      const quem = esc(G.p[me].name);
      const din = d >= 0 ? `${quem} te paga ${R(d)}` : `Você paga ${R(-d)} a ${quem}`;
      const resp = await ask(`🤝 Proposta para ${esc(o.name)}`,
        `<p>📱 Passe o aparelho para <b>${esc(o.name)}</b>.</p>
         ${quem} te dá: <b>${m >= 0 ? T[m].n : 'nenhuma propriedade'}</b><br>
         ${quem} quer: <b>${x >= 0 ? T[x].n : 'nenhuma propriedade'}</b><br>
         ${din}`,
        ['Aceitar', 'Recusar']);
      ok = resp === 0;
    }

    if (!ok) return addLog(`🤝 ${o.name} recusou a proposta.`);
    if (m >= 0) G.own[m] = j; 
    if (x >= 0) G.own[x] = me; 
    G.p[me].money -= d; 
    o.money += d;

    addLog(`🤝 Negócio fechado entre ${G.p[me].name} e ${o.name}!`);
    ui();
  });
}

socket.on('salaCriada', (c) => { salaAtual = c; $('#setup').hidden = true; $('#lobby').hidden = false; $('#codigoSala').textContent = c; });
socket.on('entrouSala', (c) => { salaAtual = c; $('#setup').hidden = true; $('#lobby').hidden = false; $('#codigoSala').textContent = c; });

// ===== CHAT DA SALA DE ESPERA =====
// cor do nome legível no fundo escuro (peão preto/escuro vira azul-claro; a cor real aparece na bolinha)
function corLegivel(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return '#7fdcff';
  const n = parseInt(m[1], 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.45 ? '#cfe9ff' : '#' + m[1];
}
function chatAdd(m) {
  const box = $('#chatMsgs'); if (!box) return;
  const div = document.createElement('div');
  div.className = 'chat-msg';
  div.innerHTML = `<i style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${esc(m.cor)};border:1px solid #fff;margin-right:5px"></i>` +
                  `<b style="color:${corLegivel(m.cor)}">${esc(m.nome)}:</b> ${esc(m.texto)}`;
  box.appendChild(div);
  while (box.children.length > 80) box.removeChild(box.firstChild);
  box.scrollTop = box.scrollHeight;
}
function enviarChat() {
  const inp = document.getElementById('chatInput');
  if (!inp) return;
  
  const texto = inp.value.trim();
  if (!texto) return;
  
  // Limpa o campo ANTES de enviar (evita duplicação visual)
  inp.value = '';
  
  // Envia para o servidor
  socket.emit('chatLobby', { codigo: salaAtual, texto });
}
socket.off('chatLobby'); socket.off('chatHistorico');
socket.on('chatLobby', chatAdd);
socket.on('chatHistorico', lista => {
  const box = $('#chatMsgs'); if (box) box.innerHTML = '';
  (lista || []).forEach(chatAdd);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target && e.target.id === 'chatInput') { e.preventDefault(); enviarChat(); }
});

let animando = false, pendente = null, jogoAcabou = false;

// quem faliu online escolhe: continuar assistindo ou voltar para a tela inicial
async function perguntarSaida() {
  const r = await ask('💥 Você perdeu tudo', 'Você saiu da partida. O que deseja fazer?', ['Continuar assistindo', 'Sair para o início']);
  if (r === 1) { socket.emit('sairSala', { codigo: salaAtual, pid: PID }); voltarParaInicio(); }
}

function aplicarEstado(s) {
  $('#lobby').hidden = true; $('#jogo').hidden = false;
  G.p = s.jogadores; G.own = s.donos; G.mort = s.mort; G.casas = s.casas; G.hotel = s.hotel; G.cur = s.vezDe; G.busy = false;
  if (document.querySelectorAll('.cell').length === 0) montaTabuleiro();
  ui();
}

socket.on('atualizarJogo', (s) => {
  if (MODO !== 'online') return;
  if (s.estado === 'fim') return;

  if (s.estado === 'jogando') {
    salvarSessao();
    if (animando) { pendente = s; return; } // espera o peão terminar de andar
    aplicarEstado(s);
  } else {
    $('#lobby').hidden = false; $('#setup').hidden = true; $('#jogo').hidden = true;
    const eu = s.jogadores.find(x => x.id === socket.id);

    let html = '<p style="color:#7fdcff; margin-bottom:10px;">Jogadores conectados:</p>';
    s.jogadores.forEach((j, i) => {
      const nomeCor = (CORES_ONLINE.find(c => c[1] === j.cor) || ['—'])[0];
      html += `<p style="font-weight:bold; color:#fff; display:flex; align-items:center; gap:8px; margin:6px 0;">
        <span style="width:18px; height:18px; border-radius:50%; background:${j.cor}; border:2px solid #fff; display:inline-block;"></span>
        ${esc(j.name)} ${i === 0 ? '(Dono)' : ''} <small style="color:#7fdcff;">· ${nomeCor}</small></p>`;
    });

    // só mostra as cores que ninguém mais escolheu (a minha continua na lista)
    const livres = CORES_ONLINE.filter(c => !s.jogadores.some(j => j !== eu && j.cor === c[1]));
    html += `<div style="margin-top:15px; padding:10px; background:#ffffff11; border-radius:8px;">
      <p style="color:#fff; font-size:14px; margin:0 0 5px 0;">Sua cor:</p>
      <select onchange="mudarCorLobby(this.value)" style="width:100%; padding:8px; border-radius:5px; border:none; font-weight:bold;">
        ${livres.map(c => `<option value="${c[1]}" ${eu && eu.cor === c[1] ? 'selected' : ''}>${c[0]}</option>`).join('')}
      </select></div>`;

    if (s.jogadores[0].id === socket.id && s.jogadores.length >= 2)
      html += `<button onclick="iniciarJogoOnline()" style="margin-top:15px; width:100%; background:#f2c500; color:#10244d; padding:12px; border:none; border-radius:8px; font-weight:bold; cursor:pointer;">▶ Iniciar Partida</button>`;

    $('#listaJogadoresLobby').innerHTML = html;
  }
});

socket.on('resultadoDados', async (d) => {
  if (MODO !== 'online') return;

  if (d.jogador === 'Sistema') {
    addLog(d.acaoMsg);
    if ((d.acaoMsg || '').startsWith('🏠')) tocar('compra'); // 🔊 compra CONFIRMADA pelo servidor
    return;
  }
  $('#dados').classList.add('rolando'); await sleep(500); $('#dados').classList.remove('rolando');
  $('#dados').textContent = `${'⚀⚁⚂⚃⚄⚅'[d.a-1]} ${'⚀⚁⚂⚃⚄⚅'[d.b-1]}`;
  addLog(`🎲 ${d.jogador} tirou ${d.a}+${d.b} = ${d.total}`);
  tocar('dados'); // 🔊
  // aluguel não tem aviso; os outros eventos entram no histórico via logAvisos()
  if (d.acaoMsg && d.acaoMsg.startsWith('Aluguel')) addLog(`🏠 ${esc(d.jogador)}: ${d.acaoMsg}`);
  if (d.acaoMsg && d.acaoMsg.startsWith('Sem dinheiro')) addLog(`🚫 ${esc(d.jogador)}: ${d.acaoMsg}`);
  if (d.acaoMsg && d.acaoMsg.startsWith('Aluguel')) setTimeout(() => tocar('aluguel'), d.total * 200); // 🔊 toca quando o peão chega

  const jogador = G.p.find(j => j.id === d.jogadorId) || G.p.find(j => j.name === d.jogador);
  animando = true;
  try {
    if (jogador) {
      if (d.posIni !== undefined) jogador.pos = d.posIni;
      ui();
      for (let i = 0; i < d.total; i++) { await sleep(200); jogador.pos = (jogador.pos + 1) % 40; tocar('passo'); ui(); }
      jogador.pos = d.posFinal; ui();
    }
    logAvisos(d.avisos);           // 📜 histórico para todos
    await mostrarAvisos(d.avisos); // preso, férias, salário, falência (para todos)
  } finally {
    animando = false;
    if (pendente) { const st = pendente; pendente = null; aplicarEstado(st); }
  }

  // eu faliu nesta jogada?
  if (!jogoAcabou && (d.avisos || []).some(a => a.tipo === 'faliu' && a.jogadorId === socket.id)) {
    await perguntarSaida();
    return;
  }

  // 🎴 os outros jogadores veem a carta por 5 segundos (sem OK)
  if (d.cartaVista && d.jogadorId !== socket.id && $('#modal').hidden) {
    const cv = d.cartaVista;
    const temaV = classificaCarta(cv.tipo, cv.v);
    tocar('carta');
    ask(TEMA_CARTA[temaV].titulo, cv.txt, [], temaV, { name: d.jogador }, 5000);
  }

  // só o jogador da vez decide; os outros só veem o aviso no histórico
    if (d.jogadorId !== socket.id || !d.acao) {
    if (d.decidindo) addLog(`⏳ ${esc(d.jogador)} está decidindo se compra ${T[d.posFinal].n}...`);
    return;
  }

  if (d.acao === 'comprar') {
    const casa = T[d.posFinal];
    ask(casa.n, `Preço: ${R(casa.p)}<br>Seu saldo: ${R(jogador.money)}`, ['Comprar', 'Não comprar']).then(r => {
      if (r === 0) { socket.emit('comprarPropriedade', salaAtual); } // 🔊 o som toca quando o servidor confirmar
      else socket.emit('recusarCompra', salaAtual);
    });
  }
  else if (d.acao === 'preso') {
    ask('🚓 Camburão!', 'Você foi preso.', ['Pagar Fiança (200k)', 'Ficar Preso']).then(r => {
      socket.emit(r === 0 ? 'pagarFianca' : 'avancarVez', salaAtual);
    });
  }
  else if (d.acao === 'carta' && d.carta) {
  // 🎴 a carta foi sorteada pelo servidor; aqui só mostramos
  const { txt, tipo, v } = d.carta;
  const tema = classificaCarta(tipo, v);
  tocar('carta'); // 🔊
  ask(TEMA_CARTA[tema].titulo, txt, ['OK'], tema)
    .then(() => socket.emit('acaoCarta', { codigo: salaAtual }));
}
});

// ⏰ servidor mandou rolar automaticamente (tempo esgotado)
socket.on('rolarAuto', () => {
  if (MODO !== 'online') return;
  $('#modal').hidden = true;
  rolar();
});

// 🔒 online: é a minha vez e estou preso → escolher fiança / habeas / ficar
socket.on('decidirPrisao', async ({ fianca, podeFianca, habeas, rodada }) => {
  if (MODO !== 'online') return;
  while (animando) await sleep(100);
  const botoes = [], acoes = [];
  if (habeas > 0) { botoes.push(`🔑 Usar Habeas Corpus (${habeas})`); acoes.push('habeas'); }
  if (podeFianca) { botoes.push(`💰 Pagar fiança (${R(fianca)})`); acoes.push('fianca'); }
  if (rodada === 2 || rodada === 3 || !podeFianca) { botoes.push(rodada === 3 ? '⏭ Ficar (perder a vez)' : '🔒 Ficar preso'); acoes.push('ficar'); }
  const r = await ask('🔒 Você está preso',
    `${rodada === 3 ? 'Saída da Prisão' : `Fiança (${rodada === 2 ? '1ª' : '2ª'} rodada)`}: <b>${R(fianca)}</b>${podeFianca ? '' : ' <small>(saldo insuficiente)</small>'}<br>Habeas Corpus: <b>${habeas}</b><br>` +
    `<small>${rodada === 3 ? 'Se ficar, perde esta vez e depois joga normalmente.' : (rodada === 2 ? `Se ficar, perde esta vez. Na próxima a fiança cai para ${R(FIANCA_2)}.` : 'Última rodada presa: pague a fiança e jogue normalmente.')}</small>`, botoes);
  socket.emit('escolhaPrisao', { codigo: salaAtual, escolha: acoes[r] });
});
socket.on('fecharPrisao', () => { $('#modal').hidden = true; });

socket.on('iniciarTimer', ({ tipo, tempo }) => {
    const el = document.getElementById('timerTurno');
    if (!el) return;
    el.style.display = 'block';
    el.style.color = '#f2c500';
    el.style.fontSize = '22px';
    el.style.fontWeight = 'bold';
    let segundos = Math.floor(tempo / 1000);
    
    // Limpa qualquer timer anterior
    if (window._timerInterval) clearInterval(window._timerInterval);

    window._timerInterval = setInterval(() => {
        el.textContent = `⏰ ${segundos}s`;
        segundos--;
        if (segundos < 0) {
            clearInterval(window._timerInterval);
            el.style.display = 'none';
        }
    }, 1000);
});

// Quando o jogador rolar ou decidir, esconde o timer (opcional, mas bom para limpar a tela)
socket.on('cancelarTimer', () => {
    const el = document.getElementById('timerTurno');
    if (el) el.style.display = 'none';
    if (window._timerInterval) clearInterval(window._timerInterval);
});


// avisos que vêm de cartas (preso, salário, falência) e eliminações
socket.on('avisos', async (lista) => {
  if (MODO !== 'online') return;
  while (animando) await sleep(100);
    logAvisos(lista);              // 📜 histórico para todos
    await mostrarAvisos(lista);
  if (!jogoAcabou && lista.some(a => a.tipo === 'faliu' && a.jogadorId === socket.id)) perguntarSaida();
});

// sobrou só um jogador: fim da partida
socket.on('fimJogo', async (d) => {
  if (MODO !== 'online') return;
  jogoAcabou = true;
  while (animando) await sleep(100);
  await sleep(300);
  await filaAviso;
  await fimDeJogo(d.vencedor, d.vencedorId === socket.id, d.resumo);
});

function mudarCorLobby(c) { socket.emit('mudarCor', { codigo: salaAtual, novaCor: c }); }
let ASSISTINDO = false;

// 👀 liga o modo "só assistindo": esconde os botões de jogo e mostra uma faixa
function entrarModoAssistir() {
  ASSISTINDO = true;
  document.body.classList.add('assistindo');
  if (!document.getElementById('faixaAssistindo')) {
    const f = document.createElement('div');
    f.id = 'faixaAssistindo';
    f.textContent = '👀 Você está assistindo a partida';
    document.body.appendChild(f);
  }
}

// depois de doar/vender: quer continuar vendo a partida ou sair de vez?
async function perguntarAssistirOuSair() {
  $('#modal').style.zIndex = 30; // fica por cima do ranking mobile
  const r = await ask('👀 E agora?',
    '<p style="margin:6px 0">Quer <b>ficar vendo a partida</b> ou <b>sair</b> de vez?</p>',
    ['👀 Ficar assistindo', '🚪 Sair']);
  return r === 0; // true = ficar assistindo
}

async function sairDoJogo() {
  $('#modal').style.zIndex = 30;

  // Quem já está só assistindo não tem bens para doar: só confirma se quer sair
  if (ASSISTINDO) {
    const r = await ask('🚪 Sair da partida', '<p style="margin:6px 0">Quer parar de assistir e voltar ao início?</p>',
      ['🚪 Sair', 'Continuar assistindo']);
    if (r === 0) { if (MODO === 'online') limparSessao(); limparJogoOffline(); location.reload(); }
    return;
  }

  if (MODO === 'online') {
    // MODO ONLINE: Pergunta o que fazer com os bens...
    const escolha = await perguntarDoacao();
    // ...e depois se quer continuar assistindo ou sair
    const assistir = await perguntarAssistirOuSair();

    // Envia a decisão para o servidor (o servidor fará o cálculo e a transferência)
    socket.emit('sairSalaComDoacao', {
      codigo: salaAtual,
      pid: PID,
      acao: escolha.acao,
      alvoId: escolha.alvoId
    });

    if (assistir) { entrarModoAssistir(); return; }

    // Volta para a tela inicial
    limparSessao();
    location.reload();
    return;
  }

  // MODO OFFLINE/IA
  const escolha = await perguntarDoacao();
  const p = G.p[G.cur];
  
  // Valorizações das propriedades
  let totalBens = 0;
  T.forEach((c, i) => {
    if (G.own[i] === G.cur) {
      totalBens += G.mort[i] ? c.p / 2 : c.p;
    }
  });
  
  // 50% do valor para o banco se escolher "banco"
  const valorVenda = Math.floor(totalBens * 0.5);

  if (escolha.acao === 'banco') {
    p.money += valorVenda;
    addLog(`${p.name} vendeu todos os bens ao Banco por ${R(valorVenda)} (50% do valor).`);
  } else if (escolha.acao === 'todos') {
    const outros = G.p.filter(x => x !== p && !x.out);
    const parte = Math.floor((p.money + totalBens) / outros.length);
    outros.forEach(o => o.money += parte);
    addLog(`${p.name} doou tudo para todos (${R(parte)} para cada).`);
  } else if (escolha.acao === 'jogador') {
    const alvo = G.p.find(x => x.name === escolha.alvoId);
    if (alvo) {
      alvo.money += (p.money + totalBens);
      addLog(`${p.name} doou tudo para ${alvo.name}.`);
    }
  }

  // Libera as propriedades
  T.forEach((c, i) => {
    if (G.own[i] === G.cur) {
      G.own[i] = -1; G.mort[i] = false; G.casas[i] = 0; G.hotel[i] = 0;
    }
  });

  p.out = true;
  p.money = 0; // O dinheiro foi doado ou o banco comprou as propriedades
  
  ui();

  // Contra a IA: pergunta se quer ficar vendo a partida ou voltar ao início
  // (no multiplayer local a partida segue com os outros jogadores, então não pergunta)
  if (MODO === 'ia') {
    const assistir = await perguntarAssistirOuSair();
    if (!assistir) { limparJogoOffline(); location.reload(); return; }
    entrarModoAssistir();
  }

  fim(); // Passa a vez
}

function iniciarJogoOnline() { socket.emit('iniciarJogo', salaAtual); }

socket.on('receberProposta', async p => {
  const nome = i => i >= 0 ? T[i].n : 'nenhuma propriedade';
  const din = p.dinheiro >= 0 ? `${esc(p.de)} te paga ${R(p.dinheiro)}` : `Você paga ${R(-p.dinheiro)}`;
  const r = await ask('🤝 Proposta de ' + esc(p.de),
    `${esc(p.de)} te dá: <b>${nome(p.dar)}</b><br>${esc(p.de)} quer: <b>${nome(p.receber)}</b><br>${din}`,
    ['Aceitar', 'Recusar']);
  socket.emit('responderNegociacao', { codigo: p.codigo, aceitou: r === 0, deId: p.deId, dar: p.dar, receber: p.receber, dinheiro: p.dinheiro });
});

// Ouve quando o leilão começa
socket.on('leilaoIniciado', ({ posCasa, nomeCasa, precoBase, jogadorRecusou }) => {
    if (MODO !== 'online') return;
    
    addLog(`🔨 ${jogadorRecusou} recusou ${nomeCasa}. Leilão iniciado!`);
    
    // Se for a vez de alguém que está online, abre a janela de leilão
    const p = G.p.find(x => x.id === socket.id);
    if (!p || p.out || p.money <= 0) return;

    setTimeout(async () => {
        const minLance = 10000; // Pode vir do servidor
        const resp = await ask(
            `🔨 Leilão: ${nomeCasa}`,
            `<p>Preço base: <b>${R(precoBase)}</b></p>
             <p>Seu saldo: <b>${R(p.money)}</b></p>
             <p>Digite seu lance (ou 0 para desistir):</p>
             <input id="valorLanceOnline" type="text" inputmode="numeric" value="${minLance.toLocaleString('pt-BR')}" placeholder="Ex.: 50.000" oninput="formatarCampoDinheiro(this)" style="width:100%; padding:8px; border-radius:5px; border:1px solid #ccc; font-size:16px;">`,
            ['Dar Lance', 'Desistir']
        );

        let lance = 0;
        if (resp === 0) {
            const input = document.getElementById('valorLanceOnline');
            lance = input ? lerDinheiro(input.value) : 0;
        }
        
        socket.emit('enviarLance', { codigo: salaAtual, valor: lance });
    }, 1000); // Pequeno delay para o modal anterior fechar
});

// Ouve as atualizações do maior lance
socket.on('atualizarLeilao', ({ maiorLance, vencedorNome }) => {
    if (MODO !== 'online') return;
    addLog(`🔨 Maior lance atual: R$ ${maiorLance.toLocaleString('pt-BR')} por ${vencedorNome}.`);
});

// Ouve o fim do leilão
socket.on('fimLeilao', () => {
    if (MODO !== 'online') return;
    // Apenas um aviso extra, a UI já atualiza com atualizarJogo
    addLog(`🏁 Leilão encerrado.`);
});

socket.on('listaSalas', (lista) => {
    const container = document.getElementById('listaSalasAtivas');
    if (!container) return;
    
    if (lista.length === 0) {
        container.innerHTML = '<p style="font-size:13px; color:#10244d;">Nenhuma sala pública no momento.</p>';
        return;
    }
    
    let html = '<p style="font-size:13px; color:#10244d; font-weight:bold; margin-bottom:5px;">Salas disponíveis:</p>';
    lista.forEach(s => {
        html += `<div style="display:flex; justify-content:space-between; align-items:center; background:#e0f2fe; padding:8px; border-radius:8px; margin-bottom:5px; border:1px solid #bae6fd;">
            <span style="color:#10244d; font-weight:bold;">Sala ${s.codigo} (${s.jogadores}/8)</span>
            <button onclick="entrarNaSalaLista('${s.codigo}')" style="padding:5px 10px; font-size:12px; background:#f2c500; color:#10244d; border:none; border-radius:5px; font-weight:bold; cursor:pointer;">Entrar</button>
        </div>`;
    });
    container.innerHTML = html;
});

// Função chamada pelo botão "Entrar"
function entrarNaSalaLista(codigo) {
    const nome = prompt("Digite seu nome para entrar:");
    if (!nome) return;
    NOME = nome;
    $('#modalOnline').hidden = true;
    socket.emit('entrarSala', { codigo, nome: NOME, pid: PID });
}

socket.on('modoEspectador', () => {
    alert('A sala está cheia. Você entrou como espectador!');
    // Esconde os botões de jogo e só mostra o tabuleiro
    $('#botoes').style.display = 'none';
});

socket.on('assumiuVaga', (idx) => {
    alert('Você assumiu uma vaga na partida!');
    $('#botoes').style.display = 'block';
});

function entrarNaSala(codigo) {
    socket.emit('entrarSala', { codigo, nome: NOME, pid: PID });
}


socket.on('cancelarTimer', () => {
    $('#timerTurno').style.display = 'none';
});

// ============================================================
// ===== RANKING MOBILE (BOTTOM SHEET) =====
// ============================================================
function abrirRanking(){
  const m = document.getElementById('modalRanking');
  if (m) m.classList.add('aberto');
  document.body.style.overflow = 'hidden';
}
function fecharRanking(){
  const m = document.getElementById('modalRanking');
  if (m) m.classList.remove('aberto');
  document.body.style.overflow = '';
}

function atualizarRankingMobile(){
  const el = document.getElementById('rankMobile');
  if (!el) return;

  el.innerHTML = G.p.map((p,i)=>({p,i,v:patrimonio(p,i)}))
    .sort((a,b)=>b.v-a.v)
    .map((o,k)=>`
      <div class="rk ${o.i===G.cur?'vez':''} ${o.p.out?'out':''}">
        <span class="pos">${['🥇','🥈','🥉'][k]||k+1}</span>
        <i class="dot" style="background:${o.p.cor}">${o.i+1}</i>
        <div class="inf">
          <b role="button" tabindex="0" title="Ver propriedades" style="cursor:pointer;text-decoration:underline dotted;" onclick="notaFiscal(${o.i})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();notaFiscal(${o.i});}">${o.p.name}${o.p.free?' 🔑':''}${o.p.jail?' 🔒':''}${o.p.ferias?' 🏖️':''}${o.p.offline?' 🔌':''}${o.i===G.cur?' ◄':''}</b>
          <small style="color:#ffb74d">▼ Perdas: ${R(perdasDe(o.p))}</small>
          <small style="color:#56B4E9">▲ Ganhos: ${R(ganhosDe(o.p))}</small>
        </div>
        <div class="tot">
          <span class="saldo${o.p.money<0?' neg':''}">💰 ${R(o.p.money)}</span>
          <small>Patrimônio: ${R(o.v)}</small>
        </div>
      </div>`).join('');

  const log = document.getElementById('logMobile');
  if (log) {
    log.innerHTML = G.historico.slice(0, 40).map(t => {
      const jogador = G.p.find(x => t.includes(x.name));
      let cor = jogador ? jogador.cor : '#00e5ff';
      let classe = '';
      if (t.startsWith('🍀'))      { cor = '#43c04a'; classe = ' lg-bonus'; }
      else if (t.startsWith('💸')) { cor = '#ff5252'; classe = ' lg-onus'; }
      return `<div class="lg${classe}" style="border-color:${cor}">${t}</div>`;
    }).join('');
  }

  const badge = document.getElementById('badgeVivos');
  if (badge) badge.textContent = G.p.filter(x=>!x.out).length;
}

// ===== PROTEÇÃO CONTRA DUPLA ABA =====
socket.on('expulsoPorNovaConexao', () => {
  alert('Você abriu o jogo em outra aba. Esta aba foi desconectada para evitar conflitos.');
  socket.disconnect(); // Desconecta o socket
  limparSessao();      // Limpa a sessão salva
  location.reload();   // Recarrega a página caindo na tela inicial
});



// ===== MODO CLARO (TEMA DIA) =====
function alternarTema() {
  const body = document.body;
  const btn = document.getElementById('btnTema');
  
  // Liga/desliga a classe do tema
  body.classList.toggle('tema-claro');
  
  // Verifica se ficou no modo claro
  const ehClaro = body.classList.contains('tema-claro');
  
  // Salva a escolha no navegador para não perder ao recarregar
  localStorage.setItem('temaClaro', ehClaro ? '1' : '0');
  
  // Muda o ícone
  btn.textContent = ehClaro ? '🌙' : '☀️';
}

// Verifica a preferência do usuário assim que a página carrega
document.addEventListener('DOMContentLoaded', () => {
  const prefereClaro = localStorage.getItem('temaClaro') === '1';
  const btn = document.getElementById('btnTema');
  
  if (prefereClaro) {
    document.body.classList.add('tema-claro');
    if (btn) btn.textContent = '🌙';
  } else {
    if (btn) btn.textContent = '☀️';
  }
});

// ===== RECONEXÃO =====
// bloqueou a tela / caiu a internet: volta sozinho, sem perguntar
socket.on('connect', () => {
  if (MODO === 'online' && salaAtual) socket.emit('reconectar', { codigo: salaAtual, pid: PID });
});
socket.on('reconectado', cod => { salaAtual = cod; MODO = 'online'; $('#setup').hidden = true; $('#modalOnline').hidden = true; });
socket.on('reconexaoFalhou', () => { limparSessao(); alert('Não foi possível voltar para essa partida (ela acabou ou o servidor reiniciou).'); location.reload(); });
socket.on('erro', m => { alert(m); location.reload(); });

// atualizou a página: pergunta se quer voltar
(async () => {
  let ses = null;
  try { ses = JSON.parse(store.get('sessao', 'null')); } catch (e) {}
  if (!ses || !ses.codigo) return;
  const r = await ask('🔄 Voltar para a partida?', `Você estava na sala <b>${esc(ses.codigo)}</b> como <b>${esc(ses.nome)}</b>.`, ['Voltar', 'Não']);
  if (r === 0) { MODO = 'online'; NOME = ses.nome; salaAtual = ses.codigo; socket.emit('reconectar', { codigo: ses.codigo, pid: PID }); }
  else { socket.emit('sairSala', { codigo: ses.codigo, pid: PID }); limparSessao(); }
})();

// 🔄 atualizou a página no meio de uma partida contra a IA / Multiplayer local: pergunta se quer voltar
(async () => {
  if (store.get('sessao')) return;           // sessão online tem prioridade
  let s = null;
  try { s = JSON.parse(store.get('jogoOffline', 'null')); } catch (e) {}
  if (!s || !s.G || !Array.isArray(s.G.p) || !s.G.p.length) return;
  const tipo = s.MODO === 'ia' ? 'contra a IA' : 'Multiplayer local';
  const nomes = s.G.p.filter(x => !x.out).map(x => esc(x.name)).join(', ');
  const r = await ask('🔄 Voltar para a partida?',
    `Você estava numa partida <b>${tipo}</b>.<br><small>Jogadores: ${nomes}</small>`, ['Voltar ao jogo', 'Sair']);
  if (r !== 0) { limparJogoOffline(); return; }
  AC = AC || new (window.AudioContext || window.webkitAudioContext)();
  MODO = s.MODO; NOME = s.NOME || NOME;
  G = s.G;
  totalGasto = s.totalGasto || {}; totalGanho = s.totalGanho || {};
  $('#setup').hidden = true; $('#jogo').hidden = false;
  $('#btnRankingFlutuante').hidden = false;
  $('#modalRanking').hidden = false;
  montaTabuleiro();
  turno();
})();

// 💾 Preenche o campo com o último nome usado neste aparelho
document.addEventListener('DOMContentLoaded', () => {
  const campo = document.getElementById('nome');
  const salvo = store.get('nomeJogador');
  if (campo && salvo && !campo.value) campo.value = salvo;
});