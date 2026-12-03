const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const TIMEOUT_ROLAR = 60000; // rolar dados
const TIMEOUT_DECIDIR = 30000; // decidir comprar

let db = null;
try {
    const { initializeApp, cert } = require('firebase-admin/app');
    const { getFirestore } = require('firebase-admin/firestore');
    let serviceAccount = process.env.FIREBASE_KEY ? JSON.parse(process.env.FIREBASE_KEY) : require('./serviceAccountKey.json');
    initializeApp({ credential: cert(serviceAccount) });
    db = getFirestore();
    console.log('✅ Firebase conectado!');
} catch (error) { console.log('⚠️ Sem Firebase.'); }

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
app.use(express.static(__dirname));

const salas = {};

// cores do modo online (iguais às do game.js)
const CORES_SALA = ['#212121','#ec407a','#e53935','#fdd835','#1e88e5','#8e24aa','#43a047','#fb8c00'];
const corLivre = sala => CORES_SALA.find(c => !sala.jogadores.some(j => j.cor === c));

const CUSTO_CASA = {rosa:120000, azul:50000, vermelho:75000, amarelo:150000,
                    laranja:80000, vclaro:100000, vescuro:100000, roxo:115000};

// sem casa = 10% do preço; cada casa dobra; hotel = 5 casas (x32)
// 'hotel' = QUANTIDADE de hotéis. Cada hotel cobra 32x o valor base; as casas soltas (0 a 4) somam por cima.
const aluguelProp = (c, casas, hotel) => {
  const base = c.p * 0.1, n = Number(hotel) || 0;
  if (n <= 0) return base * Math.pow(2, casas);
  return n * base * 32 + (casas > 0 ? base * Math.pow(2, casas) : 0);
};
const ALUGUEL_MONOPOLIO_EMPRESAS = 200000;
const temGrupo = (sala, idx, pos) => T.every((c,i) => c.t!=='p' || c.g!==T[pos].g || sala.donos[i]===idx);

// registro de ganhos e perdas (aparece no ranking)
const ganhar = (j, v) => { j.money += v; j.ganho = (j.ganho || 0) + v; };
const perder = (j, v) => { j.money -= v; j.gasto = (j.gasto || 0) + v; };

// mensagem no histórico de todos
const msg = (cod, texto) => io.to(cod).emit('resultadoDados', { a: 0, b: 0, total: 0, jogador: 'Sistema', acaoMsg: texto });


// 🆕 classifica a carta: true = Bônus (verde) | false = Ônus (vermelho)
const cartaEhBonus = (tipo, v) => tipo === 'm' ? v > 0 : ['all', 'free', 'start'].includes(tipo);

// 🎴 Cartas de Fortuna: agora são sorteadas AQUI (o navegador não decide mais o prêmio)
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

// guarda a identidade (pid) sem enviá-la aos outros jogadores
const comPid = (j, pid) => Object.defineProperty(j, 'pid', { value: pid });

const T = [
 {n:'INÍCIO',t:'in'}, {n:'Av. Hermes',t:'p',p:100000,g:'vclaro'}, {n:'Cosern',t:'c',p:200000},
 {n:'Maracajaú',t:'p',p:60000,g:'vescuro'}, {n:'Itapetinga',t:'p',p:200000,g:'vclaro'}, {n:'Roberto Freire',t:'p',p:220000,g:'vermelho'},
 {n:'CaboTelecom',t:'c',p:150000}, {n:'Princesa Isabel',t:'p',p:220000,g:'vermelho'}, {n:'Salgado Filho',t:'p',p:240000,g:'vermelho'}, {n:'FORTUNA?',t:'s'},
 {n:'PRISÃO',t:'pr'}, {n:'Rua Chile',t:'p',p:180000,g:'azul'}, {n:'Mina Brejuí',t:'c',p:200000,a:100000}, {n:'Ganho do Igapó',t:'p',p:180000,g:'azul'},
 {n:'Quarto Centenário',t:'p',p:200000,g:'azul'}, {n:'FORTUNA?',t:'s'}, {n:'Minas de Sal',t:'c',p:150000,a:60000},
 {n:'Tirol',t:'p',p:350000,g:'rosa'}, {n:'Receita Federal',t:'rf',p:-200000}, {n:'Petrópolis',t:'p',p:400000,g:'rosa'},
 {n:'FÉRIAS',t:'fe'}, {n:'Rio Branco',t:'p',p:120000,g:'roxo'}, {n:"Sam's Club",t:'c',p:150000}, {n:'João Medeiros Filho',t:'p',p:100000,g:'roxo'},
 {n:'Newton Navarro',t:'p',p:140000,g:'vescuro'}, {n:'Moema Tinoco',t:'p',p:200000,g:'vescuro'}, {n:'Parque Eólico',t:'c',p:200000},
 {n:'FORTUNA?',t:'s'}, {n:'Prudente de Morais',t:'p',p:160000,g:'vclaro'}, {n:'Praça Cívica',t:'p',p:320000,g:'laranja'},
 {n:'CAMBURÃO',t:'ca'}, {n:'Relógio',t:'p',p:300000,g:'laranja'}, {n:'FORTUNA?',t:'s'}, {n:'Afonso Pena',t:'p',p:300000,g:'laranja'},
 {n:'Caern',t:'c',p:200000}, {n:'Ponta Negra',t:'p',p:280000,g:'amarelo'}, {n:'Praia do Meio',t:'p',p:260000,g:'amarelo'},
 {n:'Restituição',t:'re',p:150000}, {n:'Redinha',t:'p',p:260000,g:'amarelo'}, {n:'Pipa',t:'p',p:300000,g:'amarelo'}
];


const FIANCA = 200000;   // 1ª rodada presa
const FIANCA_2 = 50000;  // 2ª rodada presa
const FIANCA_VISITA = 5000;  // casa PRISÃO (visita): paga R$ 5.000 para sair, senão perde 1 rodada
// jail: 3 = parou na casa Prisão · 2 = Camburão/carta (1ª rodada) · 1 = (2ª rodada)
const fiancaDe = j => j.jail === 3 ? FIANCA_VISITA : (j.jail === 2 ? FIANCA : FIANCA_2);
// empresas (cartas pretas): quem tem todas cobra o dobro
const temTodasEmpresas = (sala, dono) => T.every((c, i) => c.t !== 'c' || sala.donos[i] === dono);
const timersPrisao = {};   // fora do objeto da sala (não vai para o cliente)

// aplica a escolha do jogador preso (ou 'ficar' se o tempo acabar)
function resolverPrisao(sala, cod, escolha) {
    if (!timersPrisao[cod]) return;
    clearTimeout(timersPrisao[cod]); delete timersPrisao[cod];
    const j = sala.jogadores[sala.vezDe];
    if (!j || j.jail <= 0) return;
    io.to(j.id).emit('fecharPrisao');

    if (escolha === 'habeas' && j.free > 0) {
        j.free--; j.jail = 0;
        msg(cod, `🔑 ${j.name} usou o Habeas Corpus e saiu da prisão.`);
    } else if (escolha === 'fianca' && j.money >= fiancaDe(j)) {
        const valor = fiancaDe(j);
        perder(j, valor); j.jail = 0;
        msg(cod, `💰 ${j.name} pagou fiança de R$ ${valor.toLocaleString('pt-BR')} e saiu da prisão.`);
    } else if (j.jail === 3) {      // parou na casa Prisão: ficou, perde 1 rodada e depois joga
        j.jail = 0;
        msg(cod, `⏭ ${j.name} ficou uma rodada na Prisão e perde a vez.`);
        proxVez(sala, cod);
        io.to(cod).emit('atualizarJogo', sala);
        return;
    } else if (j.jail === 2) {      // 1ª rodada: ficou preso, perde a vez
        j.jail = 1;
        msg(cod, `🔒 ${j.name} ficou preso e perde a vez.`);
        proxVez(sala, cod);
        io.to(cod).emit('atualizarJogo', sala);
        return;
    } else {                        // 2ª rodada: paga R$ 50.000 e joga
        perder(j, Math.min(FIANCA_2, Math.max(0, j.money)));
        j.jail = 0;
        msg(cod, `🔓 ${j.name} pagou fiança de R$ ${FIANCA_2.toLocaleString('pt-BR')} e saiu da prisão.`);
    }
    // saiu: joga a vez normalmente
    io.to(j.id).emit('iniciarTimer', { tipo: 'rolar', tempo: TIMEOUT_ROLAR });
    iniciarTimerTurno(sala, cod);
    io.to(cod).emit('atualizarJogo', sala);
}

// passa a vez para o próximo jogador que ainda está na partida
// (quem está de férias ou preso perde a vez, como no modo offline)
// 🏦 hipotecada e não resgatada até a vez seguinte do dono → volta ao banco (à venda)
function liberarHipotecadas(sala, cod, idx) {
    const nomes = [];
    sala.donos.forEach((d, i) => {
        if (d === idx && sala.mort[i]) {
            sala.donos[i] = -1; sala.mort[i] = false; sala.casas[i] = 0; sala.hotel[i] = 0;
            nomes.push(T[i].n);
        }
    });
    if (nomes.length) msg(cod, `🏦 ${sala.jogadores[idx].name} não resgatou ${nomes.join(', ')}: voltou ao banco e está à venda.`);
}

function proxVez(sala, cod) {
    const n = sala.jogadores.length;
    for (let k = 0; k < n * 5; k++) {
        sala.vezDe = (sala.vezDe + 1) % n;
        const j = sala.jogadores[sala.vezDe];
        if (j.out) continue;
        liberarHipotecadas(sala, cod, sala.vezDe);
        if (j.ferias > 0) {
            j.ferias--;
            msg(cod, `🏖️ ${j.name} está de férias e perde a vez.`);
            continue;
        }
        if (j.jail > 0) {
            // 🔒 preso: o jogador escolhe (Habeas Corpus / fiança / ficar preso)
            timersPrisao[cod] = setTimeout(() => resolverPrisao(sala, cod, 'ficar'), TIMEOUT_DECIDIR);
            const valorFianca = fiancaDe(j);
            io.to(j.id).emit('decidirPrisao', { fianca: valorFianca, podeFianca: j.money >= valorFianca, habeas: j.free, rodada: j.jail });
            io.to(j.id).emit('iniciarTimer', { tipo: 'decidir', tempo: TIMEOUT_DECIDIR });
            msg(cod, `🔒 ${j.name} está preso e vai decidir: fiança (R$ ${valorFianca.toLocaleString('pt-BR')})${j.free > 0 ? ' ou Habeas Corpus' : ''}.`);
            return;
        }
        // Quando ele finalmente escolhe o jogador que vai jogar (chega no return final):
    io.to(sala.jogadores[sala.vezDe].id).emit('iniciarTimer', { tipo: 'rolar', tempo: TIMEOUT_ROLAR });
        iniciarTimerTurno(sala, cod);   // ⏰ rola sozinho se o tempo acabar
        return;
    }
}

function liberarBens(sala, idx) {
    sala.donos.forEach((d, i) => { if (d === idx) { sala.donos[i] = -1; sala.mort[i] = false; sala.casas[i] = 0; sala.hotel[i] = 0; } });
}

const patrimonioDe = (sala, idx) => sala.jogadores[idx].money +
    T.reduce((s, c, i) => s + (sala.donos[i] === idx && (c.t === 'p' || c.t === 'c') ? (sala.mort[i] ? c.p / 2 : c.p) : 0), 0);

const resumoSala = sala => sala.jogadores.map((j, i) => ({
    name: j.name, cor: j.cor, patrimonio: patrimonioDe(sala, i), ganho: j.ganho || 0, gasto: j.gasto || 0, out: !!j.out
}));

function iniciarTimerTurno(sala, codigo) {
    // Cancela timer anterior, se existir
    if (sala.timerTurno) clearTimeout(sala.timerTurno);
    
    sala.timerTurno = setTimeout(() => {
        const j = sala.jogadores[sala.vezDe];
        if (!j || j.out || sala.estado !== 'jogando') return;
        
        msg(codigo, `⏰ Tempo esgotado! ${j.name} não rolou os dados a tempo.`);
        
        // Rola automaticamente
        rolarDadosAutomatico(sala, codigo);
    }, TIMEOUT_ROLAR);
}



function darVagaAoEspectador(sala, codigo, jogadorQueSaiu) {
    if (!sala.espectadores || sala.espectadores.length === 0) return;

    const esp = sala.espectadores.shift();
    
    // Se o jogador que saiu estava com dinheiro (>0), herda. 
    // Se faliu (money = 0), entra com o saldo inicial padrão.
    const dinheiroHerdado = jogadorQueSaiu && jogadorQueSaiu.money > 0 
        ? jogadorQueSaiu.money 
        : 2560000; 

    const novoJogador = {
        id: esp.id,
        name: esp.name,
        cor: jogadorQueSaiu ? jogadorQueSaiu.cor : corLivre(sala),
        pos: jogadorQueSaiu ? jogadorQueSaiu.pos : 0,
        money: dinheiroHerdado, 
        jail: 0, free: 0, ferias: 0, out: false
    };
    comPid(novoJogador, esp.pid);
    
    // Se tinha um jogador que saiu, ele substitui no índice exato
    if (jogadorQueSaiu) {
        const idx = sala.jogadores.findIndex(x => x.id === jogadorQueSaiu.id);
        if (idx !== -1) sala.jogadores[idx] = novoJogador;
    } else {
        sala.jogadores.push(novoJogador);
    }

    io.to(esp.id).emit('assumiuVaga', sala.jogadores.findIndex(x => x.id === esp.id));
    msg(codigo, `🎮 ${esp.name} assumiu a vaga na partida!`);
    io.to(codigo).emit('atualizarJogo', sala);
}


// quem ficou com saldo negativo perde tudo e sai da partida
function varrerFalencias(sala, cod, avisos) {
    sala.jogadores.forEach((j, i) => {
        if (j.out || j.money >= 0) return;

        // Se tem propriedades, vende tudo ao banco pelo preço inicial antes de falir
        const props = T.map((c, k) => k).filter(k => sala.donos[k] === i);
        if (props.length > 0) {
            let valorVenda = 0;
            props.forEach(k => {
                valorVenda += T[k].p;
                sala.donos[k] = -1;
                sala.mort[k] = false;
                sala.casas[k] = 0;
                sala.hotel[k] = 0;
            });
            ganhar(j, valorVenda);
            msg(cod, `🏚️ ${j.name} vendeu ${props.length} propriedade(s) ao banco por R$ ${valorVenda.toLocaleString('pt-BR')} para continuar.`);
        }

        // Se mesmo assim continuar negativo, aí sim faliu
        if (j.money < 0) {
            // 🟢 SALVA OS DADOS DO JOGADOR ANTES DE ALTERAR
            const jogadorQueFaliu = { ...j };
            
            j.out = true; 
            j.money = 0;
            liberarBens(sala, i);
            avisos.push({ tipo: 'faliu', jogadorId: j.id, nome: j.name });
            msg(cod, `${j.name} faliu e saiu da partida.`);

            // 🟢 CHAMADA AQUI: O espectador assume a vaga
            darVagaAoEspectador(sala, cod, jogadorQueFaliu);
        }
    });
}

function rolarDadosAutomatico(sala, codigo) {
    const j = sala.jogadores[sala.vezDe];
    const a = 1 + Math.floor(Math.random() * 6);
    const b = 1 + Math.floor(Math.random() * 6);
    const total = a + b;
    
    // Simula o mesmo código de rolarDados... (pode chamar a função original)
    // Aqui, como simplificação, envie um evento ao invés de repetir tudo
    io.to(j.id).emit('rolarAuto', { a, b, total });
}

// se sobrou só um jogador, ele ganha
function checarVitoria(cod) {
    const sala = salas[cod];
    if (!sala || sala.estado !== 'jogando' || sala.jogadores.length < 2) return false;
    const vivos = sala.jogadores.filter(x => !x.out);
    if (vivos.length !== 1) return false;
    sala.estado = 'fim';
    io.to(cod).emit('fimJogo', { vencedor: vivos[0].name, vencedorId: vivos[0].id, resumo: resumoSala(sala) });
    setTimeout(() => { delete salas[cod]; }, 300000);
    return true;
}


const chats = {};   // histórico do chat de cada sala (fora do objeto da sala, para não ir ao cliente)

io.on('connection', (socket) => {
socket.on('criarSala', (dados) => {
    const cod = Math.random().toString(36).substring(2, 6).toUpperCase();
    salas[cod] = {
        jogadores: [comPid({ id: socket.id, name: dados.nome, cor: CORES_SALA[0], pos: 0, money: 2560000, jail: 0, free: 0, ferias: 0, out: false, casas: 0, hotel: false }, dados.pid)],
        donos: Array(40).fill(-1), casas: Array(40).fill(0), hotel: Array(40).fill(0), mort: Array(40).fill(false), vezDe: 0, estado: 'esperando',
        leilao: null // <-- ADICIONE ISSO AQUI
    };
    // ⚠️ timers NÃO podem ser enviados ao cliente (têm referência circular e derrubam o servidor)
    Object.defineProperty(salas[cod], 'timerDecisao', { value: null, writable: true, enumerable: false });
    Object.defineProperty(salas[cod], 'timerTurno',   { value: null, writable: true, enumerable: false });
    socket.join(cod);
    socket.emit('salaCriada', cod);
    io.to(cod).emit('atualizarJogo', salas[cod]);
});

socket.on('entrarSala', ({ codigo, nome, pid }) => {
    const sala = salas[codigo];
    if (!sala) return socket.emit('erro', 'Sala não encontrada');
    
    const numJogadores = sala.jogadores.length;
    const limite = 8;
    
    if (numJogadores < limite) {
        // Entra como jogador normal
        if (sala.estado !== 'esperando') return socket.emit('erro', 'A partida já começou');
        sala.jogadores.push(comPid({ id: socket.id, name: nome, cor: corLivre(sala), pos: 0, money: 2560000, jail: 0, free: 0, ferias: 0, out: false }, pid));
        socket.join(codigo);
        socket.emit('entrouSala', codigo);
        socket.emit('chatHistorico', chats[codigo] || []);
        io.to(codigo).emit('atualizarJogo', sala);
    } else {
        // Entra como espectador
        if (!sala.espectadores) sala.espectadores = [];
        sala.espectadores.push({ id: socket.id, name: nome, pid: pid });
        socket.join(codigo);
        socket.emit('entrouSala', codigo);
        socket.emit('modoEspectador'); // Avisa o cliente para mudar a tela
        io.to(codigo).emit('msg', `${nome} entrou como espectador.`);
    }
});

    socket.on('mudarCor', ({ codigo, novaCor }) => {
        const sala = salas[codigo];
        if (!sala || sala.estado !== 'esperando') return;
        const j = sala.jogadores.find(x => x.id === socket.id);
        if (!j) return;
        const ocupada = sala.jogadores.some(x => x !== j && x.cor === novaCor);
        if (CORES_SALA.includes(novaCor) && !ocupada) j.cor = novaCor;
        // manda para todos (se a cor estava ocupada, a lista de quem tentou volta à cor anterior)
        io.to(codigo).emit('atualizarJogo', sala);
    });

        socket.on('chatLobby', ({ codigo, texto }) => {
        const sala = salas[codigo];
        if (!sala || sala.estado !== 'esperando') return;          // só na sala de espera
        const j = sala.jogadores.find(x => x.id === socket.id);
        if (!j) return;                                            // só quem é jogador da sala
        texto = String(texto || '').replace(/\s+/g, ' ').trim().slice(0, 200);
        if (!texto) return;
        const agora = Date.now();
        if (socket._ultimoChat && agora - socket._ultimoChat < 700) return;   // anti-spam
        socket._ultimoChat = agora;
        const m = { nome: j.name, cor: j.cor, texto };
        (chats[codigo] = chats[codigo] || []).push(m);
        if (chats[codigo].length > 50) chats[codigo].shift();      // guarda só as últimas 50
        io.to(codigo).emit('chatLobby', m);
    });


    socket.on('iniciarJogo', (codigo) => {
        if (salas[codigo]) {
            salas[codigo].estado = 'jogando';
            delete chats[codigo];
            io.to(codigo).emit('atualizarJogo', salas[codigo]);
            const p1 = salas[codigo].jogadores[salas[codigo].vezDe];
            if (p1) io.to(p1.id).emit('iniciarTimer', { tipo: 'rolar', tempo: TIMEOUT_ROLAR });
            iniciarTimerTurno(salas[codigo], codigo);
        }
    });

    socket.on('rolarDados', async (codigo) => {
        const sala = salas[codigo];
        if (!sala || sala.estado !== 'jogando') return;
        const j = sala.jogadores[sala.vezDe];
        if (j.id !== socket.id) return; // só o jogador da vez pode rolar
        if (timersPrisao[codigo]) return; // ainda decidindo a prisão

        // Cancela o timer se o jogador rolou manualmente
         if (sala.timerTurno) { clearTimeout(sala.timerTurno); sala.timerTurno = null; }
        io.to(codigo).emit('cancelarTimer');

        const a = 1 + Math.floor(Math.random() * 6), b = 1 + Math.floor(Math.random() * 6), total = a + b;
        const posIni = j.pos;
        j.pos = (posIni + total) % 40;

        const avisos = [];
        if (j.pos < posIni) { // passou pelo Início
            ganhar(j, 200000);
            avisos.push({ tipo: 'salario', jogadorId: j.id, nome: j.name, valor: 200000 });
        }

        const casa = T[j.pos];
        let acao = null;
        let cartaSorteada = null;
        let acaoMsg = '';

        if (casa.t === 'p' || casa.t === 'c') {
            const dono = sala.donos[j.pos];
            if (dono === -1 && j.money < casa.p) {
                // 💸 sem dinheiro: NÃO oferece a compra (igual ao modo local)
                acaoMsg = `Sem dinheiro para comprar ${casa.n}`;
            } else if (dono === -1) {
            acao = 'comprar';

                // 🟢 INICIA O TIMER DE DECISÃO AQUI
                io.to(j.id).emit('iniciarTimer', { tipo: 'comprar', tempo: TIMEOUT_DECIDIR });

                sala.timerDecisao = setTimeout(() => {
                    const jAtual = sala.jogadores[sala.vezDe];
                    if (!jAtual || jAtual.out) return;
                    msg(codigo, `⏰ Tempo esgotado! ${jAtual.name} não decidiu. Compra recusada automaticamente.`);
                    // Chama a lógica de recusa DIRETO no servidor (simulando o que o evento recusarCompra faria)
                    // Em vez de duplicar código, criamos uma função que faz isso.
                    // O mais simples é forçar a ação igual ao evento 'recusarCompra':
                    const jIndex = sala.vezDe;
                    const j2 = sala.jogadores[jIndex];
                    msg(codigo, `🚫 ${j2.name} recusou ${T[j2.pos].n}. Iniciando leilão!`);
                    sala.leilao = {
                        posCasa: j2.pos,
                        maiorLance: 0,
                        vencedorIdx: -1,
                        lancesEnviados: [],
                        ativo: true
                    };
                    sala.jogadores.forEach(jog => {
                        if (!jog.out && jog.money > 0 && !jog.offline) {
                            io.to(jog.id).emit('leilaoIniciado', {
                                posCasa: j2.pos,
                                nomeCasa: T[j2.pos].n,
                                precoBase: T[j2.pos].p,
                                jogadorRecusou: j2.name
                            });
                        }
                    });
                }, TIMEOUT_DECIDIR);
            } else if (dono !== sala.vezDe && !sala.mort[j.pos]) {
                let aluguelBase = casa.t === 'c' ? (temTodasEmpresas(sala, dono) ? ALUGUEL_MONOPOLIO_EMPRESAS : (casa.a || 80000)) * total : aluguelProp(casa, sala.casas[j.pos], sala.hotel[j.pos]);
                perder(j, aluguelBase);
                ganhar(sala.jogadores[dono], aluguelBase);
                acaoMsg = `Aluguel de R$ ${aluguelBase.toLocaleString('pt-BR')} pago a ${sala.jogadores[dono].name}`;
            }
        } else if (casa.t === 'ca') {
            j.pos = 10; j.jail = 2;
            acao = 'preso';
            acaoMsg = 'Caiu no Camburão e foi para a Prisão!';
            avisos.push({ tipo: 'preso', jogadorId: j.id, nome: j.name });
        } else if (casa.t === 'rf') {
            perder(j, 200000);
            acaoMsg = 'Pagou R$ 200.000 à Receita Federal';
            avisos.push({ tipo: 'receita', jogadorId: j.id, nome: j.name, valor: 200000 });
        } else if (casa.t === 're') {
            ganhar(j, 150000);
            acaoMsg = 'Recebeu R$ 150.000 de Restituição';
            avisos.push({ tipo: 'restituicao', jogadorId: j.id, nome: j.name, valor: 150000 });
        } else if (casa.t === 'pr') {
            j.jail = 3; // perde 1 rodada ou paga R$ 5.000 para sair
            acaoMsg = 'Caiu na Prisão: perde 1 rodada ou paga R$ 5.000 para sair.';
            avisos.push({ tipo: 'visita', jogadorId: j.id, nome: j.name });
        } else if (casa.t === 'fe') {
            j.ferias = 2;
            acaoMsg = 'Tirou férias!';
            avisos.push({ tipo: 'ferias', jogadorId: j.id, nome: j.name });
        } else if (casa.t === 's') {
            acao = 'carta';
            const [ctxt, ctipo, cv] = CARTAS[Math.floor(Math.random() * CARTAS.length)];
            cartaSorteada = { txt: ctxt, tipo: ctipo, v: cv || 0 };
            sala.cartaPendente = { jogadorId: j.id, ...cartaSorteada };
        }

        varrerFalencias(sala, codigo, avisos);

        if (db) { try { await db.collection('salas').doc(codigo).set({ jogadores: sala.jogadores, vezDe: sala.vezDe, atualizadoEm: new Date() }, { merge: true }); } catch (e) {} }

               const resultado = { a, b, total, jogador: j.name, jogadorId: j.id, posIni, posFinal: j.pos, acaoMsg, avisos };
        // só quem jogou recebe a janela (comprar, carta, preso)
        socket.emit('resultadoDados', { ...resultado, acao, carta: cartaSorteada });
        // os outros só veem o peão andar e o aviso no histórico
        socket.to(codigo).emit('resultadoDados', { ...resultado, acao: null, decidindo: acao === 'comprar', cartaVista: cartaSorteada });

        if (!acao && casa.t !== 'ca') {
            proxVez(sala,codigo);
            io.to(codigo).emit('atualizarJogo', sala);
        }
        checarVitoria(codigo);
    });

    socket.on('comprarPropriedade', (codigo) => {
        const sala = salas[codigo]; if (!sala) return;
        if (sala.timerDecisao){
            clearTimeout(sala.timerDecisao); 
            sala.timerDecisao = null;
        }

        const j = sala.jogadores[sala.vezDe];
        if (j.id !== socket.id) return;
        const casa = T[j.pos];

        if (sala.donos[j.pos] === -1 && j.money >= casa.p) {
            perder(j, casa.p);
            sala.donos[j.pos] = sala.vezDe;
            msg(codigo, `🏠 ${j.name} comprou ${casa.n} por R$ ${casa.p.toLocaleString('pt-BR')}.`);

            // 🟢 AQUI: Avisa todos os clientes para animar
            io.to(codigo).emit('animarCompra', { pos: j.pos, cor: j.cor });

        } else {
            msg(codigo, `❌ ${j.name} não tinha dinheiro para comprar ${casa.n}.`);
        }
        proxVez(sala, codigo);
        io.to(codigo).emit('atualizarJogo', sala);
    });

socket.on('recusarCompra', (codigo) => {
    const sala = salas[codigo]; if (!sala) return;
    const j = sala.jogadores[sala.vezDe];
    if (j.id !== socket.id) return;
    
    msg(codigo, `🚫 ${j.name} recusou ${T[j.pos].n}. Iniciando leilão!`);
    
    // Cria o estado do leilão
    sala.leilao = {
        posCasa: j.pos,
        maiorLance: 0,
        vencedorIdx: -1,
        lancesEnviados: [], // IDs dos jogadores que já deram lance
        ativo: true
    };

    // Avisa apenas os jogadores que estão ONLINE e ATIVOS
    sala.jogadores.forEach(jog => {
        if (!jog.out && jog.money > 0 && !jog.offline) {
            io.to(jog.id).emit('leilaoIniciado', {
                posCasa: j.pos,
                nomeCasa: T[j.pos].n,
                precoBase: T[j.pos].p,
                jogadorRecusou: j.name
            });
        }
    });
});

socket.on('enviarLance', ({ codigo, valor }) => {
    const sala = salas[codigo]; if (!sala || !sala.leilao || !sala.leilao.ativo) return;
    
    const jIndex = sala.jogadores.findIndex(x => x.id === socket.id);
    const j = sala.jogadores[jIndex];
    
    // Regras do lance
    if (j.out || j.money <= 0) return;
    if (valor > j.money) return socket.emit('erro', 'Você não tem esse dinheiro!');
    if (valor > 0 && valor <= sala.leilao.maiorLance) return socket.emit('erro', 'Seu lance precisa ser maior que o atual.');

    // Registra o lance
    if (valor > sala.leilao.maiorLance) {
        sala.leilao.maiorLance = valor;
        sala.leilao.vencedorIdx = jIndex;
        msg(codigo, `🔨 ${j.name} deu um lance de R$ ${valor.toLocaleString('pt-BR')}.`);
    } else {
        msg(codigo, `🚫 ${j.name} desistiu.`);
    }

    sala.leilao.lancesEnviados.push(socket.id);

    // Envia atualização para todos sobre o maior lance
    io.to(codigo).emit('atualizarLeilao', {
        maiorLance: sala.leilao.maiorLance,
        vencedorNome: sala.leilao.vencedorIdx >= 0 ? sala.jogadores[sala.leilao.vencedorIdx].name : 'Ninguém',
        posCasa: sala.leilao.posCasa
    });

    // Verifica se todos os jogadores ativos já deram o lance
    const ativos = sala.jogadores.filter(x => !x.out && x.money > 0 && !x.offline);
    
    if (sala.leilao.lancesEnviados.length >= ativos.length) {
        sala.leilao.ativo = false;
        
          if (sala.leilao.vencedorIdx !== -1 && sala.leilao.maiorLance > 0) {
            const vencedor = sala.jogadores[sala.leilao.vencedorIdx];
            perder(vencedor, sala.leilao.maiorLance);
            sala.donos[sala.leilao.posCasa] = sala.leilao.vencedorIdx;
            msg(codigo, `🏆 ${vencedor.name} ganhou o leilão de ${T[sala.leilao.posCasa].n} por R$ ${sala.leilao.maiorLance.toLocaleString('pt-BR')}!`);

            // 🟢 AQUI: Avisa todos os clientes para animar
            io.to(codigo).emit('animarCompra', { pos: sala.leilao.posCasa, cor: vencedor.cor });
        } else {
            msg(codigo, `🔨 O leilão de ${T[sala.leilao.posCasa].n} terminou sem lances.`);
        }

        sala.leilao = null;
        
        // 🟢 Passa a vez. O proxVez já lida com jogadores que saíram ou estão presos.
        proxVez(sala, codigo);
        
        io.to(codigo).emit('atualizarJogo', sala);
        io.to(codigo).emit('fimLeilao');
    }
});

// ===== OUVINTE DE ANIMAÇÃO ONLINE =====
socket.on('animarCompra', ({ pos, cor }) => {
  animarCompra(pos, cor);
});


socket.on('acaoCarta', ({ codigo }) => {   // 🔒 só o código da sala vem do cliente
    const sala = salas[codigo]; if (!sala) return;
    const j = sala.jogadores[sala.vezDe];
    if (j.id !== socket.id) return; // só o jogador da vez aplica a carta
    // usa a carta que o SERVIDOR sorteou (ignora qualquer valor vindo do navegador)
    const pend = sala.cartaPendente;
    if (!pend || pend.jogadorId !== socket.id) return;
    delete sala.cartaPendente;
    const { tipo, txt } = pend; const v = Number(pend.v) || 0;

    // 🆕 mostra a carta no histórico de TODOS os jogadores
    const ehBonus = cartaEhBonus(tipo, v);
    const textoCarta = String(txt || '').replace(/[<>]/g, '').slice(0, 220);
    if (textoCarta) {
        msg(codigo, `${ehBonus ? '🍀' : '💸'} ${j.name} tirou ${ehBonus ? 'BÔNUS' : 'ÔNUS'}: ${textoCarta}`);
    }

    const outros = sala.jogadores.filter(x => x !== j && !x.out);
    const avisos = [];

    if (tipo === 'm') { if (v >= 0) ganhar(j, v); else perder(j, -v); }
    else if (tipo === 'all') outros.forEach(o => { perder(o, v); ganhar(j, v); });
    else if (tipo === 'each') outros.forEach(o => { ganhar(o, v); perder(j, v); });
    else if (tipo === 'jail') {
        j.pos = 10; j.jail = 2;
        avisos.push({ tipo: 'preso', jogadorId: j.id, nome: j.name });
    }
    else if (tipo === 'free') j.free++;
    else if (tipo === 'start') {
        j.pos = 0; ganhar(j, 200000);
        avisos.push({ tipo: 'salario', jogadorId: j.id, nome: j.name, valor: 200000 });
    }
    else if (tipo === 'bankrupt') { // perde metade do saldo atual
        const perdido = Math.max(0, Math.floor(j.money / 2));
        perder(j, perdido);
        avisos.push({ tipo: 'falencia', jogadorId: j.id, nome: j.name, valor: perdido });

        // Se ficou negativo, vende propriedades ao banco (preço inicial) antes de falir
        if (j.money < 0) {
            const props = T.map((c, k) => k).filter(k => sala.donos[k] === sala.vezDe);
            if (props.length > 0) {
                let valorVenda = 0;
                props.forEach(k => {
                    valorVenda += T[k].p;
                    sala.donos[k] = -1;
                    sala.mort[k] = false;
                    sala.casas[k] = 0;
                    sala.hotel[k] = 0;
                });
                ganhar(j, valorVenda);
                msg(codigo, `🏚️ ${j.name} vendeu ${props.length} propriedade(s) ao banco por R$ ${valorVenda.toLocaleString('pt-BR')} para continuar.`);
            }
        }
    }

    varrerFalencias(sala, codigo, avisos);
    proxVez(sala, codigo);
    io.to(codigo).emit('atualizarJogo', sala);
    if (avisos.length) io.to(codigo).emit('avisos', avisos);
    checarVitoria(codigo);
});

    socket.on('construir', ({ codigo, pos }) => {
        const sala = salas[codigo]; if (!sala) return;
        const dono = sala.donos[pos], jog = sala.jogadores[dono];
        if (dono < 0 || !jog || jog.id !== socket.id || T[pos].t !== 'p' || sala.mort[pos] || !temGrupo(sala, dono, pos)) return;
        const custo = CUSTO_CASA[T[pos].g];
        if (jog.money < custo) return;
        perder(jog, custo);
        if (sala.casas[pos] < 4) sala.casas[pos]++; else { sala.casas[pos] = 0; sala.hotel[pos] = (sala.hotel[pos] || 0) + 1; }
        io.to(codigo).emit('atualizarJogo', sala);
    });

    socket.on('hipotecarPropriedade', ({ codigo, pos, hipotecar }) => {
        const sala = salas[codigo];
        if (!sala) return;

        const jogadorIndex = sala.donos[pos];
        if (jogadorIndex === -1) return;

        const jogador = sala.jogadores[jogadorIndex];

        if (hipotecar) {
            jogador.money += T[pos].p / 2;
            sala.mort[pos] = true;
        } else {
            const custoResgate = T[pos].p * 0.55;
            if (jogador.money >= custoResgate) {
                jogador.money -= custoResgate;
                sala.mort[pos] = false;
            }
        }

        io.to(codigo).emit('atualizarJogo', sala);
    });

    socket.on('escolhaPrisao', ({ codigo, escolha }) => {
        const sala = salas[codigo]; if (!sala) return;
        if (sala.jogadores[sala.vezDe].id !== socket.id) return;
        resolverPrisao(sala, codigo, escolha);
    });

    socket.on('pagarFianca', async (codigo) => {
        const sala = salas[codigo];
        if (sala) {
            const j = sala.jogadores[sala.vezDe];
            if (j.id !== socket.id) return;
            const valor = fiancaDe(j);   // mesma regra do resto do jogo (200k na 1ª rodada, 50k na 2ª)
            if (j.jail > 0 && j.money >= valor) { perder(j, valor); j.jail = 0; j.pos = 10; msg(codigo, `💰 ${j.name} pagou fiança de R$ ${valor.toLocaleString('pt-BR')}.`); }
            proxVez(sala,codigo);
            io.to(codigo).emit('atualizarJogo', sala);
        }
    });

        socket.on('avancarVez', (codigo) => {
        const sala = salas[codigo]; if (!sala) return;
        if (sala.jogadores[sala.vezDe].id !== socket.id) return; // só o jogador da vez encerra a vez
        proxVez(sala, codigo);
        io.to(codigo).emit('atualizarJogo', sala);
    });

    socket.on('proporNegociacao', ({ codigo, jogadorAlvoId, dar, receber, dinheiro }) => {
        const sala = salas[codigo];
        if (!sala) return;
        const jogadorAtual = sala.jogadores[sala.vezDe];
        io.to(jogadorAlvoId).emit('receberProposta', { de: jogadorAtual.name, deId: socket.id, dar, receber, dinheiro, codigo });
    });

    socket.on('responderNegociacao', ({ codigo, aceitou, deId, dar, receber, dinheiro }) => {
        const sala = salas[codigo];
        if (!sala) return;
        const alvo = sala.jogadores.find(j => j.id === socket.id);
        const proponente = sala.jogadores.find(j => j.id === deId);

        if (!alvo || !proponente) return;

        if (aceitou) {
            const iProp = sala.jogadores.findIndex(j => j.id === deId);
            const iAlvo = sala.jogadores.findIndex(j => j.id === socket.id);
            if (dar >= 0) sala.donos[dar] = iAlvo;         // o que o proponente DÁ vai para o alvo
            if (receber >= 0) sala.donos[receber] = iProp; // o que ele RECEBE vai para o proponente

            proponente.money -= dinheiro;
            alvo.money += dinheiro;

            io.to(codigo).emit('atualizarJogo', sala);
            msg(codigo, `Negócio fechado entre ${proponente.name} e ${alvo.name}!`);
        } else {
            msg(codigo, `${alvo.name} recusou a proposta de ${proponente.name}.`);
        }
    });

       socket.on('reconectar', ({ codigo, pid }) => {
        const sala = salas[codigo];
        const j = sala && sala.estado === 'jogando' && sala.jogadores.find(x => x.pid === pid);
        if (!j || j.out) return socket.emit('reconexaoFalhou');

        // 🟢 PROTEÇÃO CONTRA RECONEXÃO DUPLA: 
        // Se o jogador já estiver online na sala, avisa a aba antiga para fechar
        if (!j.offline && j.id !== socket.id) {
            io.to(j.id).emit('expulsoPorNovaConexao');
        }

        const estavaOff = j.offline;
        j.id = socket.id; j.offline = false; delete j.offlineDesde;
        socket.join(codigo);
        socket.emit('reconectado', codigo);
        if (estavaOff) msg(codigo, `${j.name} voltou para a partida.`);
        io.to(codigo).emit('atualizarJogo', sala);
    });

   socket.on('sairSala', ({ codigo, pid } = {}) => {
    const sala = salas[codigo]; if (!sala) return;
    const idx = sala.jogadores.findIndex(j => j.pid === pid);
    if (idx === -1) return;
    if (sala.estado === 'esperando') {
        sala.jogadores.splice(idx, 1);
        if (sala.jogadores.length === 0) delete salas[codigo]; else io.to(codigo).emit('atualizarJogo', sala);
        return;
    }
    if (sala.estado !== 'jogando') return;
    const j = sala.jogadores[idx];
    if (j.out) return;
    
    // Guardamos a referência do jogador que saiu antes de alterar
    const jogadorQueSaiu = { ...j }; 

    j.out = true; j.offline = true; j.offlineDesde = Date.now();
    liberarBens(sala, idx);
    msg(codigo, `${j.name} saiu da partida.`);
    
    // 🟢 CHAMADA AQUI: Tenta dar a vaga para quem está na fila
    darVagaAoEspectador(sala, codigo, jogadorQueSaiu);

    if (sala.vezDe === idx) proxVez(sala, codigo);
    io.to(codigo).emit('atualizarJogo', sala);
    checarVitoria(codigo);
});
    socket.on('sairSalaComDoacao', ({ codigo, pid, acao, alvoId }) => {
        const sala = salas[codigo];
        if (!sala) return;
        
        const idx = sala.jogadores.findIndex(j => j.pid === pid);
        if (idx === -1) return;
        
        const j = sala.jogadores[idx];
        if (j.out) return;

        // Calcula o valor total dos bens (considerando hipotecas)
        let totalBens = 0;
        T.forEach((c, i) => {
            if (sala.donos[i] === idx) {
                totalBens += sala.mort[i] ? c.p / 2 : c.p;
            }
        });

        // Ação baseada na escolha do jogador
        if (acao === 'banco') {
            const valorVenda = Math.floor(totalBens * 0.5);
            j.money += valorVenda;
            msg(codigo, `🏦 ${j.name} vendeu todas as propriedades ao Banco por R$ ${valorVenda.toLocaleString('pt-BR')}.`);
        
        } else if (acao === 'todos') {
            const outros = sala.jogadores.filter((x, i) => i !== idx && !x.out);
            const totalCaixa = j.money + totalBens;
            const parte = Math.floor(totalCaixa / outros.length);
            
            outros.forEach(o => o.money += parte);
            msg(codigo, `🎁 ${j.name} doou todos os seus bens para todos os jogadores (R$ ${parte.toLocaleString('pt-BR')} para cada).`);
            
        } else if (acao === 'jogador' && alvoId) {
            // Procura o alvo pela ID do socket ou pelo nome (dependendo de como veio)
            const alvo = sala.jogadores.find(x => (x.id === alvoId || x.name === alvoId) && !x.out);
            if (alvo) {
                const totalCaixa = j.money + totalBens;
                alvo.money += totalCaixa;
                msg(codigo, `🎁 ${j.name} doou todos os seus bens para ${alvo.name} (R$ ${totalCaixa.toLocaleString('pt-BR')}).`);
            } else {
                msg(codigo, `⚠️ O alvo da doação de ${j.name} não foi encontrado. Bens foram para o Banco.`);
            }
        }

        // Libera as propriedades do jogador que está saindo
        liberarBens(sala, idx);
        
        j.out = true;
        j.offline = true;
        j.offlineDesde = Date.now();

        // Tenta dar a vaga para um espectador (se houver)
        darVagaAoEspectador(sala, codigo, { ...j });

        if (sala.vezDe === idx) proxVez(sala, codigo);
        
        io.to(codigo).emit('atualizarJogo', sala);
        checarVitoria(codigo);
    });    


    socket.on('pedirSalas', () => {
    const lista = Object.keys(salas).map(cod => ({
        codigo: cod,
        jogadores: salas[cod].jogadores.length,
        max: 8,
        estado: salas[cod].estado // 'esperando' ou 'jogando'
    })).filter(s => s.estado === 'esperando' || s.jogadores < 8);
    socket.emit('listaSalas', lista);
});




    socket.on('disconnect', () => {
        for (const cod in salas) {
            const sala = salas[cod], idx = sala.jogadores.findIndex(j => j.id === socket.id);
            if (idx === -1) continue;
            if (sala.estado === 'jogando') {
                const j = sala.jogadores[idx];
                if (j.out) break;
                j.offline = true; j.offlineDesde = Date.now();
                msg(cod, `${j.name} saiu (conexão perdida). Pode voltar a qualquer momento.`);
                io.to(cod).emit('atualizarJogo', sala);
            } else if (sala.estado === 'esperando') {
                sala.jogadores.splice(idx, 1);
                if (sala.jogadores.length === 0) delete salas[cod]; else io.to(cod).emit('atualizarJogo', sala);
            }
            break;
        }
    });
});

// pula a vez de quem está offline há mais de 20s (ou saiu); apaga salas vazias após 10 min
setInterval(() => {
    const agora = Date.now();
    for (const cod in salas) {
        const sala = salas[cod];
        if (sala.estado !== 'jogando') continue;

        // 🟢 NOVO: NÃO pula a vez se houver um leilão ativo
        if (sala.leilao && sala.leilao.ativo) continue;

        if (sala.jogadores.every(j => j.out || (j.offline && agora - j.offlineDesde > 600000))) { delete salas[cod]; continue; }
        const j = sala.jogadores[sala.vezDe];
        if (j && (j.out || (j.offline && agora - j.offlineDesde > 20000))) {
            if (!j.out) msg(cod, `Vez de ${j.name} pulada (offline).`);
            proxVez(sala,cod);
            io.to(cod).emit('atualizarJogo', sala);
        }
    }
}, 2000);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`RODANDO NA PORTA ${PORT} - versão 4`));