/**
 * Magias do SRD 5.1 (ciclo 22), com nome em português e o original ao lado. O resumo é
 * nosso, uma ou duas frases: a regra completa fica com o mestre e o SRD. Carregue sob
 * demanda: const { spells } = await import("../../lib/srd/spells.ts").
 *
 * Cada linha: id|nome|nome original|círculo|escola|tempo|alcance|componentes|duração|
 * marcas (c = concentração, r = ritual)|classes|resumo.
 * Classes: b bardo, c clérigo, d druida, p paladino, r patrulheiro, s feiticeiro,
 * k bruxo, w mago. Tempo: A ação, B ação bônus, R reação; o resto vai por extenso.
 *
 * As magias que rolam dano ou cura têm a conta em `rolls`. Essa lista vai também para
 * private.guild_srd_spells: scripts/srd-spells-sql.mjs gera o trecho da migração, e um
 * teste confere as duas.
 */
export type SpellClass =
  | "bard"
  | "cleric"
  | "druid"
  | "paladin"
  | "ranger"
  | "sorcerer"
  | "warlock"
  | "wizard";
export type SpellMode =
  "ataque_corpo" | "ataque_distancia" | "resistencia" | "cura" | "automatico";
export type SpellRoll = {
  mode: SpellMode;
  /** Atributo da resistência (0 FOR … 5 CAR), só em "resistencia". */
  save: number | null;
  /** "1d10", "3d4+3", "4d6+4d6". */
  dice: string;
  damage_type: string | null;
  /** Soma o modificador do atributo de conjuração (Curar Ferimentos). */
  add_mod: boolean;
  /** Truque que melhora nos níveis 5, 11 e 17: mais dados ou mais raios. */
  cantrip_scale: "dados" | "raios" | null;
  /** O que soma por círculo acima do mínimo: "1d6", "1d4+1", "1 raio". */
  upcast_dice: string | null;
};
export type Spell = {
  id: string;
  name: string;
  en: string;
  level: number;
  school: string;
  time: string;
  range: string;
  components: string;
  duration: string;
  concentration: boolean;
  ritual: boolean;
  classes: SpellClass[];
  summary: string;
  roll: SpellRoll | null;
};
export const schools: Record<string, string> = {
  abj: "Abjuração",
  adv: "Adivinhação",
  con: "Conjuração",
  enc: "Encantamento",
  evo: "Evocação",
  ilu: "Ilusão",
  nec: "Necromancia",
  tra: "Transmutação",
};
const classCodes: Record<string, SpellClass> = {
  b: "bard",
  c: "cleric",
  d: "druid",
  p: "paladin",
  r: "ranger",
  s: "sorcerer",
  k: "warlock",
  w: "wizard",
};
const times: Record<string, string> = {
  A: "1 ação",
  B: "1 ação bônus",
  R: "1 reação",
};
const data = `
acid-splash|Respingo Ácido|Acid Splash|0|con|A|18 m|VS|Instantânea||sw|Uma bolha de ácido atinge uma ou duas criaturas próximas entre si.
chill-touch|Toque Arrepiante|Chill Touch|0|nec|A|36 m|VS|1 rodada||skw|Uma mão espectral fere com frio necrótico e impede o alvo de recuperar PV até o seu próximo turno.
dancing-lights|Globos de Luz|Dancing Lights|0|evo|A|36 m|VSM|1 minuto|c|bsw|Cria até quatro luzes flutuantes que você move pelo ar.
druidcraft|Arte Druídica|Druidcraft|0|tra|A|9 m|VS|Instantânea||d|Pequenos efeitos da natureza: prever o tempo, abrir uma flor, um cheiro ou um sopro de vento.
eldritch-blast|Rajada Mística|Eldritch Blast|0|evo|A|36 m|VS|Instantânea||k|Um raio de energia crepitante; nos níveis mais altos, dispara mais raios.
fire-bolt|Raio de Fogo|Fire Bolt|0|evo|A|36 m|VS|Instantânea||sw|Arremessa um cisco de fogo que queima a criatura ou o objeto atingido.
guidance|Orientação|Guidance|0|adv|A|Toque|VS|1 minuto|c|cd|O alvo soma 1d4 a um teste de atributo à escolha dele.
light|Luz|Light|0|evo|A|Toque|VM|1 hora||bcsw|Um objeto passa a brilhar como uma tocha.
mage-hand|Mão Mágica|Mage Hand|0|con|A|9 m|VS|1 minuto||bskw|Uma mão espectral manipula objetos leves à distância.
mending|Consertar|Mending|0|tra|1 minuto|Toque|VSM|Instantânea||bcdsw|Conserta uma quebra ou um rasgo pequeno num objeto.
message|Mensagem|Message|0|tra|A|36 m|VSM|1 rodada||bsw|Sussurra uma mensagem que só o alvo ouve, e ele pode responder.
minor-illusion|Ilusão Menor|Minor Illusion|0|ilu|A|9 m|SM|1 minuto||bskw|Cria um som ou a imagem de um objeto pequeno.
poison-spray|Rajada de Veneno|Poison Spray|0|con|A|3 m|VS|Instantânea||dskw|Uma nuvem de gás tóxico atinge uma criatura próxima.
prestidigitation|Prestidigitação|Prestidigitation|0|tra|A|3 m|VS|1 hora||bskw|Truques menores: limpar, aquecer, acender uma vela, deixar uma marca ou um cheiro.
produce-flame|Criar Chamas|Produce Flame|0|con|A|Pessoal|VS|10 minutos||d|Uma chama na mão ilumina e pode ser arremessada contra um alvo.
ray-of-frost|Raio de Gelo|Ray of Frost|0|evo|A|18 m|VS|Instantânea||sw|Um raio gelado fere e reduz o deslocamento do alvo em 3 m.
resistance|Resistência|Resistance|0|abj|A|Toque|VSM|1 minuto|c|cd|O alvo soma 1d4 a um teste de resistência à escolha dele.
sacred-flame|Chama Sagrada|Sacred Flame|0|evo|A|18 m|VS|Instantânea||c|Uma chama radiante desce sobre o alvo; cobertura não ajuda contra ela.
shillelagh|Bordão Místico|Shillelagh|0|tra|B|Toque|VSM|1 minuto||d|Seu bordão ou clava ataca com o atributo de conjuração e causa 1d8.
shocking-grasp|Toque Chocante|Shocking Grasp|0|evo|A|Toque|VS|Instantânea||sw|Um choque elétrico; quem é atingido não usa reação até o próximo turno.
spare-the-dying|Poupar os Moribundos|Spare the Dying|0|nec|A|Toque|VS|Instantânea||c|Estabiliza uma criatura viva com 0 PV.
thaumaturgy|Taumaturgia|Thaumaturgy|0|tra|A|9 m|V|1 minuto||c|Sinais de poder: voz trovejante, chamas que tremulam, tremores leves.
true-strike|Golpe Certeiro|True Strike|0|adv|A|9 m|S|1 rodada|c|bskw|Você lê a defesa do alvo e tem vantagem no primeiro ataque contra ele no próximo turno.
vicious-mockery|Zombaria Viciosa|Vicious Mockery|0|enc|A|18 m|V|Instantânea||b|Um insulto encantado fere a mente e dá desvantagem no próximo ataque do alvo.
alarm|Alarme|Alarm|1|abj|1 minuto|9 m|VSM|8 horas|r|rw|Avisa você quando alguém entra na área protegida.
animal-friendship|Amizade Animal|Animal Friendship|1|enc|A|9 m|VSM|24 horas||bdr|Convence uma fera de que você não quer lhe fazer mal.
bane|Perdição|Bane|1|enc|A|9 m|VSM|1 minuto|c|bc|Até três criaturas subtraem 1d4 de ataques e resistências.
bless|Bênção|Bless|1|enc|A|9 m|VSM|1 minuto|c|cp|Até três criaturas somam 1d4 a ataques e resistências.
burning-hands|Mãos Flamejantes|Burning Hands|1|evo|A|Pessoal (cone de 4,5 m)|VS|Instantânea||sw|Um leque de chamas sai dos seus dedos e queima quem está no cone.
charm-person|Enfeitiçar Pessoa|Charm Person|1|enc|A|9 m|VS|1 hora||bdskw|Um humanoide passa a vê-lo como amigo até a magia acabar.
color-spray|Leque Cromático|Color Spray|1|ilu|A|Pessoal (cone de 4,5 m)|VSM|1 rodada||sw|Cores ofuscantes cegam criaturas, começando pelas de menos PV.
command|Comando|Command|1|enc|A|18 m|V|1 rodada||cp|Uma ordem de uma palavra que o alvo obedece no próximo turno.
comprehend-languages|Compreender Idiomas|Comprehend Languages|1|adv|A|Pessoal|VSM|1 hora|r|bskw|Você entende qualquer idioma falado ou escrito.
create-or-destroy-water|Criar ou Destruir Água|Create or Destroy Water|1|tra|A|9 m|VSM|Instantânea||cd|Cria ou elimina água num recipiente ou numa área.
cure-wounds|Curar Ferimentos|Cure Wounds|1|evo|A|Toque|VS|Instantânea||bcdpr|Uma criatura tocada recupera pontos de vida.
detect-evil-and-good|Detectar o Bem e o Mal|Detect Evil and Good|1|adv|A|Pessoal|VS|10 minutos|c|cp|Sente aberrações, celestiais, corruptores, fadas, infernais e mortos-vivos por perto.
detect-magic|Detectar Magia|Detect Magic|1|adv|A|Pessoal|VS|10 minutos|cr|bcdprsw|Sente a presença de magia a até 9 m e a escola de cada uma.
detect-poison-and-disease|Detectar Veneno e Doença|Detect Poison and Disease|1|adv|A|Pessoal|VSM|10 minutos|cr|cdpr|Sente venenos, criaturas venenosas e doenças por perto.
disguise-self|Disfarçar-se|Disguise Self|1|ilu|A|Pessoal|VS|1 hora||bsw|Muda a sua aparência, roupas e equipamento.
divine-favor|Favor Divino|Divine Favor|1|evo|B|Pessoal|VS|1 minuto|c|p|Seus ataques com arma causam 1d4 radiante a mais.
entangle|Constrição|Entangle|1|con|A|27 m|VS|1 minuto|c|d|Plantas brotam e prendem quem estiver na área.
expeditious-retreat|Recuo Acelerado|Expeditious Retreat|1|tra|B|Pessoal|VS|10 minutos|c|skw|Pode Disparar com uma ação bônus em cada turno.
faerie-fire|Fogo das Fadas|Faerie Fire|1|evo|A|18 m|V|1 minuto|c|bd|Contorna criaturas com luz: ataques contra elas têm vantagem e elas não ficam invisíveis.
false-life|Vitalidade Falsa|False Life|1|nec|A|Pessoal|VSM|1 hora||sw|Ganha 1d4 + 4 PV temporários.
feather-fall|Queda Suave|Feather Fall|1|tra|R|18 m|VM|1 minuto||bsw|Até cinco criaturas caem devagar e sem dano.
find-familiar|Encontrar Familiar|Find Familiar|1|con|1 hora|3 m|VSM|Instantânea|r|w|Um espírito em forma de animal passa a servi-lo.
floating-disk|Disco Flutuante|Floating Disk|1|con|A|9 m|VSM|1 hora|r|w|Um disco de força carrega até 250 kg e o acompanha.
fog-cloud|Névoa Obscurecente|Fog Cloud|1|con|A|36 m|VS|1 hora|c|drsw|Uma esfera de neblina densa encobre a área.
goodberry|Bom Fruto|Goodberry|1|tra|A|Toque|VSM|Instantânea||dr|Cria dez frutos que curam 1 PV cada e alimentam por um dia.
grease|Área Escorregadia|Grease|1|con|A|18 m|VSM|1 minuto||w|Cobre o chão de graxa: quem passa pode cair.
guiding-bolt|Raio Guiador|Guiding Bolt|1|evo|A|36 m|VS|1 rodada||c|Um raio de luz fere, e o próximo ataque contra o alvo tem vantagem.
healing-word|Palavra Curativa|Healing Word|1|evo|B|18 m|V|Instantânea||bcd|Uma palavra devolve PV a uma criatura que você vê.
hellish-rebuke|Repreensão Infernal|Hellish Rebuke|1|evo|R|18 m|VS|Instantânea||k|Quem o feriu é envolvido por chamas infernais.
heroism|Heroísmo|Heroism|1|enc|A|Toque|VS|1 minuto|c|bp|O alvo fica imune a medo e ganha PV temporários a cada turno.
hideous-laughter|Riso Histérico|Hideous Laughter|1|enc|A|9 m|VSM|1 minuto|c|bw|O alvo cai no chão, rindo sem parar.
hunters-mark|Marca do Caçador|Hunter's Mark|1|adv|B|27 m|V|1 hora|c|r|Marca uma presa: seus ataques causam 1d6 a mais e você a rastreia melhor.
identify|Identificação|Identify|1|adv|1 minuto|Toque|VSM|Instantânea|r|bw|Revela as propriedades de um item mágico.
illusory-script|Escrita Ilusória|Illusory Script|1|ilu|1 minuto|Toque|SM|10 dias|r|bkw|Escreve uma mensagem que só quem você escolher consegue ler.
inflict-wounds|Infligir Ferimentos|Inflict Wounds|1|nec|A|Toque|VS|Instantânea||c|Um toque carregado de energia necrótica.
jump|Salto|Jump|1|tra|A|Toque|VSM|1 minuto||drsw|Triplica a distância de salto do alvo.
longstrider|Passos Longos|Longstrider|1|tra|A|Toque|VSM|1 hora||bdrw|O deslocamento do alvo aumenta em 3 m.
mage-armor|Armadura Arcana|Mage Armor|1|abj|A|Toque|VSM|8 horas||sw|Sem armadura, a CA do alvo vira 13 + Destreza.
magic-missile|Mísseis Mágicos|Magic Missile|1|evo|A|36 m|VS|Instantânea||sw|Três dardos de força que nunca erram o alvo.
protection-from-evil-and-good|Proteção contra o Bem e o Mal|Protection from Evil and Good|1|abj|A|Toque|VSM|10 minutos|c|cpkw|Protege contra aberrações, celestiais, corruptores, fadas, infernais e mortos-vivos.
purify-food-and-drink|Purificar Alimentos|Purify Food and Drink|1|tra|A|3 m|VS|Instantânea|r|cdp|Tira o veneno e a doença de comida e bebida.
sanctuary|Santuário|Sanctuary|1|abj|B|9 m|VSM|1 minuto||c|Quem quiser atacar o alvo precisa antes passar numa resistência de Sabedoria.
shield|Escudo Arcano|Shield|1|abj|R|Pessoal|VS|1 rodada||sw|Uma barreira invisível dá +5 na CA até o seu próximo turno.
shield-of-faith|Escudo da Fé|Shield of Faith|1|abj|B|18 m|VSM|10 minutos|c|cp|Um campo cintilante dá +2 na CA do alvo.
silent-image|Imagem Silenciosa|Silent Image|1|ilu|A|18 m|VSM|10 minutos|c|bsw|Cria a imagem de um objeto, criatura ou fenômeno, sem som.
sleep|Sono|Sleep|1|enc|A|27 m|VSM|1 minuto||bsw|Põe para dormir criaturas que somem até 5d8 PV, das mais fracas às mais fortes.
speak-with-animals|Falar com Animais|Speak with Animals|1|adv|A|Pessoal|VS|10 minutos|r|bdr|Você entende e é entendido por feras.
thunderwave|Onda Trovejante|Thunderwave|1|evo|A|Pessoal (cubo de 4,5 m)|VS|Instantânea||bdsw|Uma onda de força trovejante fere e empurra quem está perto.
unseen-servant|Servo Invisível|Unseen Servant|1|con|A|18 m|VSM|1 hora|r|bkw|Uma força invisível faz tarefas simples para você.
acid-arrow|Flecha Ácida|Acid Arrow|2|evo|A|27 m|VSM|Instantânea||w|Uma flecha de ácido fere na hora e de novo no fim do turno seguinte.
aid|Auxílio|Aid|2|abj|A|9 m|VSM|8 horas||cp|Até três criaturas ganham 5 PV máximos e atuais.
alter-self|Alterar-se|Alter Self|2|tra|A|Pessoal|VS|1 hora|c|sw|Muda o próprio corpo: respirar na água, nova aparência ou armas naturais.
animal-messenger|Mensageiro Animal|Animal Messenger|2|enc|A|9 m|VSM|24 horas|r|bdr|Um animal pequeno leva sua mensagem a um lugar conhecido.
arcane-lock|Tranca Arcana|Arcane Lock|2|abj|A|Toque|VSM|Até ser dissipada||w|Tranca uma porta, janela ou baú por magia.
arcanists-magic-aura|Aura Mágica do Arcanista|Arcanist's Magic Aura|2|ilu|A|Toque|VSM|24 horas||w|Engana as magias de detecção sobre um objeto ou criatura.
augury|Augúrio|Augury|2|adv|1 minuto|Pessoal|VSM|Instantânea|r|c|Pergunta se um plano próximo trará bem ou mal.
barkskin|Pele de Árvore|Barkskin|2|tra|A|Toque|VSM|1 hora|c|dr|A CA do alvo não fica abaixo de 16.
blindness-deafness|Cegueira/Surdez|Blindness/Deafness|2|nec|A|9 m|V|1 minuto||bcsw|Deixa um inimigo cego ou surdo.
blur|Nublar|Blur|2|ilu|A|Pessoal|V|1 minuto|c|sw|Sua imagem tremula: ataques contra você têm desvantagem.
calm-emotions|Acalmar Emoções|Calm Emotions|2|enc|A|18 m|VS|1 minuto|c|bc|Suprime medo, encanto ou hostilidade numa área.
continual-flame|Chama Contínua|Continual Flame|2|evo|A|Toque|VSM|Até ser dissipada||cw|Uma chama sem calor que nunca se apaga.
darkness|Escuridão|Darkness|2|evo|A|18 m|VM|10 minutos|c|skw|Uma esfera de escuridão mágica que nem visão no escuro atravessa.
darkvision|Visão no Escuro|Darkvision|2|tra|A|Toque|VSM|8 horas||drsw|O alvo enxerga no escuro a até 18 m.
detect-thoughts|Detectar Pensamentos|Detect Thoughts|2|adv|A|Pessoal|VSM|1 minuto|c|bsw|Lê os pensamentos superficiais de quem está por perto.
enhance-ability|Aprimorar Atributo|Enhance Ability|2|tra|A|Toque|VSM|1 hora|c|bcds|Dá vantagem nos testes de um atributo, com um efeito extra.
enlarge-reduce|Aumentar/Reduzir|Enlarge/Reduce|2|tra|A|9 m|VSM|1 minuto|c|sw|Dobra ou reduz pela metade o tamanho de uma criatura ou objeto.
enthrall|Enfeitiçar Plateia|Enthrall|2|enc|A|18 m|VS|1 minuto||bk|Prende a atenção das criaturas à sua volta.
find-steed|Encontrar Montaria|Find Steed|2|con|10 minutos|9 m|VS|Instantânea||p|Convoca uma montaria leal e inteligente.
find-traps|Encontrar Armadilhas|Find Traps|2|adv|A|36 m|VS|Instantânea||cdr|Sente se há armadilhas à vista.
flame-blade|Lâmina Flamejante|Flame Blade|2|evo|B|Pessoal|VSM|10 minutos|c|d|Uma lâmina de fogo na mão, para ataques corpo a corpo mágicos.
flaming-sphere|Esfera Flamejante|Flaming Sphere|2|con|A|18 m|VSM|1 minuto|c|dw|Uma esfera de fogo que você conduz e que queima quem está ao lado.
gentle-repose|Repouso Tranquilo|Gentle Repose|2|nec|A|Toque|VSM|10 dias|r|cw|Impede que um corpo apodreça ou se levante como morto-vivo.
gust-of-wind|Lufada de Vento|Gust of Wind|2|evo|A|Pessoal (linha de 18 m)|VSM|1 minuto|c|dsw|Uma ventania empurra criaturas e apaga chamas.
heat-metal|Esquentar Metal|Heat Metal|2|tra|A|18 m|VSM|1 minuto|c|bd|Um objeto de metal fica em brasa e queima quem o segura.
hold-person|Imobilizar Pessoa|Hold Person|2|enc|A|18 m|VSM|1 minuto|c|bcdskw|Um humanoide fica paralisado.
invisibility|Invisibilidade|Invisibility|2|ilu|A|Toque|VSM|1 hora|c|bskw|O alvo fica invisível até atacar ou conjurar.
knock|Arrombar|Knock|2|tra|A|18 m|V|Instantânea||bsw|Abre uma fechadura, com um barulho ouvido de longe.
lesser-restoration|Restauração Menor|Lesser Restoration|2|abj|A|Toque|VS|Instantânea||bcdpr|Acaba com uma doença ou com cegueira, surdez, paralisia ou veneno.
levitate|Levitação|Levitate|2|tra|A|18 m|VSM|10 minutos|c|sw|Faz uma criatura ou objeto subir e flutuar.
locate-animals-or-plants|Localizar Animais ou Plantas|Locate Animals or Plants|2|adv|A|Pessoal|VSM|Instantânea|r|bdr|Indica a fera ou planta mais próxima do tipo escolhido.
locate-object|Localizar Objeto|Locate Object|2|adv|A|Pessoal|VSM|10 minutos|c|bcdprw|Sente a direção de um objeto conhecido.
magic-mouth|Boca Encantada|Magic Mouth|2|ilu|1 minuto|9 m|VSM|Até ser dissipada|r|bw|Um objeto repete uma mensagem quando algo acontece.
magic-weapon|Arma Mágica|Magic Weapon|2|tra|B|Toque|VS|1 hora|c|pw|Uma arma vira mágica, com +1 no ataque e no dano.
mirror-image|Imagem Espelhada|Mirror Image|2|ilu|A|Pessoal|VS|1 minuto||skw|Três cópias ilusórias confundem quem ataca você.
misty-step|Passo Nebuloso|Misty Step|2|con|B|Pessoal|V|Instantânea||skw|Você se teleporta para um ponto a até 9 m.
moonbeam|Raio Lunar|Moonbeam|2|evo|A|36 m|VSM|1 minuto|c|d|Um feixe de luz prateada fere quem entra ou começa o turno nele.
pass-without-trace|Passos sem Pegadas|Pass without Trace|2|abj|A|Pessoal|VSM|1 hora|c|dr|O grupo ganha +10 em Furtividade e não deixa rastros.
prayer-of-healing|Oração de Cura|Prayer of Healing|2|evo|10 minutos|9 m|V|Instantânea||c|Até seis criaturas recuperam PV.
protection-from-poison|Proteção contra Veneno|Protection from Poison|2|abj|A|Toque|VS|1 hora||cdpr|Neutraliza um veneno e protege contra novos.
ray-of-enfeeblement|Raio de Enfraquecimento|Ray of Enfeeblement|2|nec|A|18 m|VS|1 minuto|c|kw|O alvo causa só metade do dano com armas de Força.
rope-trick|Truque de Corda|Rope Trick|2|tra|A|Toque|VSM|1 hora||w|Uma corda leva a um esconderijo fora do mundo.
scorching-ray|Raio Ardente|Scorching Ray|2|evo|A|36 m|VS|Instantânea||sw|Três raios de fogo, cada um com o próprio ataque.
see-invisibility|Ver o Invisível|See Invisibility|2|adv|A|Pessoal|VSM|1 hora||bsw|Você vê criaturas e objetos invisíveis.
shatter|Despedaçar|Shatter|2|evo|A|18 m|VSM|Instantânea||bskw|Um estrondo agudo fere quem está numa esfera de 3 m.
silence|Silêncio|Silence|2|ilu|A|36 m|VS|10 minutos|cr|bcr|Nenhum som entra ou sai de uma esfera de 6 m.
spider-climb|Patas de Aranha|Spider Climb|2|tra|A|Toque|VSM|1 hora|c|skw|O alvo anda por paredes e tetos.
spike-growth|Crescer Espinhos|Spike Growth|2|tra|A|45 m|VSM|10 minutos|c|dr|Espinhos ocultos ferem quem anda pela área.
spiritual-weapon|Arma Espiritual|Spiritual Weapon|2|evo|B|18 m|VS|1 minuto||c|Uma arma flutuante ataca com uma ação bônus.
suggestion|Sugestão|Suggestion|2|enc|A|9 m|VM|8 horas|c|bskw|O alvo segue uma sugestão razoável.
warding-bond|Vínculo Protetor|Warding Bond|2|abj|A|Toque|VSM|1 hora||c|O alvo ganha +1 na CA e nas resistências, e você divide o dano dele.
web|Teia|Web|2|con|A|18 m|VSM|1 hora|c|sw|Uma teia grudenta prende quem está na área.
zone-of-truth|Zona da Verdade|Zone of Truth|2|enc|A|18 m|VS|10 minutos||bcp|Quem está na área não consegue mentir de propósito.
animate-dead|Animar Mortos|Animate Dead|3|nec|1 minuto|3 m|VSM|Instantânea||cw|Ergue um esqueleto ou zumbi que obedece a você.
beacon-of-hope|Sinal de Esperança|Beacon of Hope|3|abj|A|9 m|VS|1 minuto|c|c|Aliados têm vantagem em Sabedoria e contra a morte e recebem a cura máxima.
bestow-curse|Rogar Maldição|Bestow Curse|3|nec|A|Toque|VS|1 minuto|c|bcw|Amaldiçoa o alvo com um efeito à sua escolha.
blink|Piscar|Blink|3|tra|A|Pessoal|VS|1 minuto||sw|No fim de cada turno, pode sumir para o Plano Etéreo.
call-lightning|Convocar Relâmpagos|Call Lightning|3|con|A|36 m|VS|10 minutos|c|d|Uma nuvem de tempestade derruba raios onde você mandar.
clairvoyance|Clarividência|Clairvoyance|3|adv|10 minutos|1,5 km|VSM|10 minutos|c|bcsw|Um sensor invisível vê ou ouve num lugar conhecido.
conjure-animals|Conjurar Animais|Conjure Animals|3|con|A|18 m|VS|1 hora|c|dr|Espíritos de fera lutam ao seu lado.
counterspell|Contramágica|Counterspell|3|abj|R|18 m|S|Instantânea||skw|Interrompe uma magia que alguém está conjurando.
create-food-and-water|Criar Alimentos e Água|Create Food and Water|3|con|A|9 m|VS|Instantânea||cp|Alimenta quinze pessoas ou cinco montarias por um dia.
daylight|Luz do Dia|Daylight|3|evo|A|18 m|VS|1 hora||cdprs|Uma esfera de luz do dia que dissipa a escuridão mágica.
dispel-magic|Dissipar Magia|Dispel Magic|3|abj|A|36 m|VS|Instantânea||bcdpskw|Acaba com magias num alvo; as mais fortes pedem um teste.
fear|Medo|Fear|3|ilu|A|Pessoal (cone de 9 m)|VSM|1 minuto|c|bskw|Criaturas no cone largam o que seguram e fogem de você.
feign-death|Fingir de Morto|Feign Death|3|nec|A|Toque|VSM|1 hora|r|bcdw|O alvo parece morto e resiste a quase todo dano.
fireball|Bola de Fogo|Fireball|3|evo|A|45 m|VSM|Instantânea||sw|Uma explosão de chamas numa esfera de 6 m.
fly|Voo|Fly|3|tra|A|Toque|VSM|10 minutos|c|skw|O alvo voa com deslocamento de 18 m.
gaseous-form|Forma Gasosa|Gaseous Form|3|tra|A|Toque|VSM|1 hora|c|skw|O alvo vira névoa e passa por frestas.
glyph-of-warding|Glifo de Proteção|Glyph of Warding|3|abj|1 hora|Toque|VSM|Até ser dissipada||bcw|Uma runa que explode ou libera uma magia quando ativada.
haste|Velocidade|Haste|3|tra|A|9 m|VSM|1 minuto|c|sw|Dobra o deslocamento, dá +2 na CA e uma ação a mais.
hypnotic-pattern|Padrão Hipnótico|Hypnotic Pattern|3|ilu|A|36 m|SM|1 minuto|c|bskw|Cores hipnóticas deixam quem vê enfeitiçado e parado.
lightning-bolt|Relâmpago|Lightning Bolt|3|evo|A|Pessoal (linha de 30 m)|VSM|Instantânea||sw|Um raio em linha reta fere todos no caminho.
magic-circle|Círculo Mágico|Magic Circle|3|abj|1 minuto|3 m|VSM|1 hora||cpkw|Um círculo que segura certos tipos de criatura.
major-image|Imagem Maior|Major Image|3|ilu|A|36 m|VSM|10 minutos|c|bskw|Uma ilusão com som, cheiro e temperatura.
mass-healing-word|Palavra Curativa em Massa|Mass Healing Word|3|evo|B|18 m|V|Instantânea||c|Até seis criaturas que você vê recuperam PV.
meld-into-stone|Fundir-se à Pedra|Meld into Stone|3|tra|A|Toque|VS|8 horas|r|cd|Você entra numa pedra e fica dentro dela.
nondetection|Indetectável|Nondetection|3|abj|A|Toque|VSM|8 horas||brw|O alvo não pode ser achado por adivinhação.
phantom-steed|Montaria Fantasma|Phantom Steed|3|ilu|1 minuto|9 m|VS|1 hora|r|w|Um cavalo quase real e muito veloz.
plant-growth|Ampliar Plantas|Plant Growth|3|tra|A|45 m|VS|Instantânea||bdr|Plantas crescem e fecham a passagem, ou a colheita melhora.
protection-from-energy|Proteção contra Energia|Protection from Energy|3|abj|A|Toque|VS|1 hora|c|cdrsw|Resistência a ácido, frio, fogo, elétrico ou trovejante.
remove-curse|Remover Maldição|Remove Curse|3|abj|A|Toque|VS|Instantânea||cpkw|Acaba com as maldições sobre uma criatura ou objeto.
revivify|Revivificar|Revivify|3|nec|A|Toque|VSM|Instantânea||cp|Traz de volta, com 1 PV, quem morreu há menos de um minuto.
sending|Enviar Mensagem|Sending|3|evo|A|Ilimitado|VSM|1 rodada||bcw|Manda uma mensagem curta a alguém conhecido, em qualquer lugar.
sleet-storm|Tempestade de Granizo|Sleet Storm|3|con|A|45 m|VSM|1 minuto|c|dsw|Granizo e gelo cobrem a área, derrubam e cegam.
slow|Lentidão|Slow|3|tra|A|36 m|VSM|1 minuto|c|sw|Até seis criaturas ficam lentas e perdem ações.
speak-with-dead|Falar com os Mortos|Speak with Dead|3|nec|A|3 m|VSM|10 minutos||bc|Um cadáver responde a cinco perguntas.
speak-with-plants|Falar com Plantas|Speak with Plants|3|tra|A|Pessoal|VS|10 minutos||bdr|Você conversa com plantas e as convence a ajudar.
spirit-guardians|Guardiões Espirituais|Spirit Guardians|3|con|A|Pessoal (raio de 4,5 m)|VSM|10 minutos|c|c|Espíritos o cercam e ferem os inimigos por perto.
stinking-cloud|Névoa Fétida|Stinking Cloud|3|con|A|27 m|VSM|1 minuto|c|bsw|Uma nuvem nauseante faz quem está nela perder o turno.
tiny-hut|Pequena Cabana|Tiny Hut|3|evo|1 minuto|Pessoal|VSM|8 horas|r|bw|Uma cúpula que protege o grupo durante o descanso.
tongues|Idiomas|Tongues|3|adv|A|Toque|VM|1 hora||bcskw|O alvo entende e fala qualquer idioma.
vampiric-touch|Toque Vampírico|Vampiric Touch|3|nec|A|Pessoal|VS|1 minuto|c|kw|Um toque drena vida e cura você pela metade do dano.
water-breathing|Respirar na Água|Water Breathing|3|tra|A|9 m|VSM|24 horas|r|drsw|Até dez criaturas respiram embaixo d'água.
water-walk|Andar na Água|Water Walk|3|tra|A|9 m|VSM|1 hora|r|cdrs|Até dez criaturas andam sobre líquidos.
wind-wall|Muralha de Vento|Wind Wall|3|evo|A|36 m|VSM|1 minuto|c|dr|Uma parede de vento que desvia flechas e fere ao surgir.
arcane-eye|Olho Arcano|Arcane Eye|4|adv|A|9 m|VSM|1 hora|c|w|Um olho invisível voa e mostra o que vê.
banishment|Banimento|Banishment|4|abj|A|18 m|VSM|1 minuto|c|cpskw|Manda o alvo para outro plano enquanto a magia durar.
black-tentacles|Tentáculos Negros|Black Tentacles|4|con|A|27 m|VSM|1 minuto|c|w|Tentáculos agarram e esmagam quem está na área.
blight|Praga|Blight|4|nec|A|9 m|VS|Instantânea||dskw|Seca a vida do alvo; plantas sofrem o pior.
compulsion|Compulsão|Compulsion|4|enc|A|9 m|VS|1 minuto|c|b|Obriga criaturas a andar na direção que você escolher.
confusion|Confusão|Confusion|4|enc|A|27 m|VSM|1 minuto|c|bdsw|Criaturas na área agem ao acaso.
conjure-minor-elementals|Conjurar Elementais Menores|Conjure Minor Elementals|4|con|1 minuto|27 m|VS|1 hora|c|dw|Elementais pequenos aparecem para ajudar.
conjure-woodland-beings|Conjurar Seres da Floresta|Conjure Woodland Beings|4|con|A|18 m|VSM|1 hora|c|dr|Fadas aparecem para lutar ao seu lado.
control-water|Controlar a Água|Control Water|4|tra|A|90 m|VSM|10 minutos|c|cdw|Abre, inunda, desvia ou faz girar uma massa de água.
death-ward|Proteção contra a Morte|Death Ward|4|abj|A|Toque|VS|8 horas||cp|Na primeira vez que cairia a 0 PV, o alvo fica com 1.
dimension-door|Porta Dimensional|Dimension Door|4|con|A|150 m|V|Instantânea||bskw|Teleporta você, e talvez um aliado, a até 150 m.
divination|Adivinhação|Divination|4|adv|A|Pessoal|VSM|Instantânea|r|c|Uma resposta verdadeira sobre algo que acontecerá em breve.
dominate-beast|Dominar Fera|Dominate Beast|4|enc|A|18 m|VS|1 minuto|c|ds|Você controla uma fera.
fabricate|Fabricar|Fabricate|4|tra|10 minutos|36 m|VS|Instantânea||w|Transforma matéria-prima em objetos prontos.
faithful-hound|Cão Fiel|Faithful Hound|4|con|A|9 m|VSM|8 horas||w|Um cão invisível vigia e morde quem se aproxima.
fire-shield|Escudo de Fogo|Fire Shield|4|evo|A|Pessoal|VSM|10 minutos||w|Chamas o protegem do frio ou do fogo e queimam quem o golpeia.
freedom-of-movement|Movimentação Livre|Freedom of Movement|4|abj|A|Toque|VSM|1 hora||bcdr|Nada prende nem retarda o alvo.
giant-insect|Inseto Gigante|Giant Insect|4|tra|A|9 m|VS|10 minutos|c|d|Insetos comuns viram gigantes e obedecem a você.
greater-invisibility|Invisibilidade Maior|Greater Invisibility|4|ilu|A|Toque|VS|1 minuto|c|bsw|O alvo fica invisível mesmo atacando.
guardian-of-faith|Guardião da Fé|Guardian of Faith|4|con|A|9 m|V|8 horas||c|Um guardião espectral fere inimigos que se aproximam.
hallucinatory-terrain|Terreno Alucinatório|Hallucinatory Terrain|4|ilu|10 minutos|90 m|VSM|24 horas||bdkw|Uma paisagem inteira parece outra.
ice-storm|Tempestade de Gelo|Ice Storm|4|evo|A|90 m|VSM|Instantânea||dsw|Pedras de gelo caem e deixam o chão difícil.
locate-creature|Localizar Criatura|Locate Creature|4|adv|A|Pessoal|VSM|1 hora|c|bcdprw|Sente a direção de uma criatura conhecida.
phantasmal-killer|Assassino Fantasmagórico|Phantasmal Killer|4|ilu|A|36 m|VS|1 minuto|c|w|O pior medo do alvo ganha forma e o fere por dentro.
polymorph|Metamorfose|Polymorph|4|tra|A|18 m|VSM|1 hora|c|bdsw|Transforma uma criatura numa fera.
private-sanctum|Santuário Particular|Private Sanctum|4|abj|10 minutos|36 m|VSM|24 horas||w|Protege uma área contra espiões e magia.
resilient-sphere|Esfera Resiliente|Resilient Sphere|4|evo|A|9 m|VSM|1 minuto|c|w|Uma esfera de força prende o alvo e nada a atravessa.
secret-chest|Baú Secreto|Secret Chest|4|con|A|Toque|VSM|Instantânea||w|Esconde um baú no Plano Etéreo para buscar depois.
stone-shape|Moldar Rochas|Stone Shape|4|tra|A|Toque|VSM|Instantânea||cdw|Dá a forma que você quiser a um bloco de pedra.
stoneskin|Pele de Pedra|Stoneskin|4|abj|A|Toque|VSM|1 hora|c|drsw|Resistência a dano de armas não mágicas.
wall-of-fire|Muralha de Fogo|Wall of Fire|4|evo|A|36 m|VSM|1 minuto|c|dsw|Uma parede de chamas queima quem a atravessa.
animate-objects|Animar Objetos|Animate Objects|5|tra|A|36 m|VS|1 minuto|c|bsw|Até dez objetos ganham vida e lutam por você.
antilife-shell|Concha Antivida|Antilife Shell|5|abj|A|Pessoal (raio de 3 m)|VS|1 hora|c|d|Criaturas vivas não conseguem se aproximar de você.
awaken|Despertar|Awaken|5|tra|8 horas|Toque|VSM|Instantânea||bd|Uma fera ou planta ganha inteligência e fala.
cloudkill|Névoa Mortal|Cloudkill|5|con|A|36 m|VS|10 minutos|c|sw|Uma nuvem venenosa que se arrasta pelo chão.
commune|Comunhão|Commune|5|adv|1 minuto|Pessoal|VSM|1 minuto|r|c|Três perguntas de sim ou não à sua divindade.
commune-with-nature|Comunhão com a Natureza|Commune with Nature|5|adv|1 minuto|Pessoal|VS|Instantânea|r|dr|Você aprende sobre o terreno à sua volta.
cone-of-cold|Cone de Frio|Cone of Cold|5|evo|A|Pessoal (cone de 18 m)|VSM|Instantânea||sw|Uma rajada de ar gelado num cone enorme.
conjure-elemental|Conjurar Elemental|Conjure Elemental|5|con|1 minuto|27 m|VSM|1 hora|c|dw|Um elemental aparece e obedece enquanto você se concentra.
contact-other-plane|Contato Extraplanar|Contact Other Plane|5|adv|1 minuto|Pessoal|V|1 minuto|r|kw|Cinco perguntas a uma entidade de outro plano, com risco para a mente.
contagion|Contágio|Contagion|5|nec|A|Toque|VS|7 dias||cd|Um toque transmite uma doença mágica.
creation|Criação|Creation|5|ilu|1 minuto|9 m|VSM|Especial||sw|Cria por um tempo um objeto de matéria vegetal ou mineral.
dispel-evil-and-good|Dissipar o Bem e o Mal|Dispel Evil and Good|5|abj|A|Pessoal|VSM|1 minuto|c|cp|Protege contra criaturas de outros planos e as manda de volta.
dominate-person|Dominar Pessoa|Dominate Person|5|enc|A|18 m|VS|1 minuto|c|bsw|Você controla um humanoide.
dream|Sonho|Dream|5|ilu|1 minuto|Especial|VSM|8 horas||bkw|Entra nos sonhos de alguém para falar ou aterrorizar.
flame-strike|Coluna de Chamas|Flame Strike|5|evo|A|18 m|VSM|Instantânea||c|Uma coluna de fogo divino desce do céu.
geas|Missão|Geas|5|enc|1 minuto|18 m|V|30 dias||bcdpw|Obriga o alvo a cumprir uma tarefa, ou sofrer.
greater-restoration|Restauração Maior|Greater Restoration|5|abj|A|Toque|VSM|Instantânea||bcd|Acaba com encantos, petrificação, maldições e outros males graves.
hallow|Consagrar|Hallow|5|evo|24 horas|Toque|VSM|Até ser dissipada||c|Consagra um lugar contra certas criaturas.
hold-monster|Imobilizar Monstro|Hold Monster|5|enc|A|27 m|VSM|1 minuto|c|bskw|Qualquer criatura fica paralisada.
insect-plague|Praga de Insetos|Insect Plague|5|con|A|90 m|VSM|10 minutos|c|cds|Um enxame de gafanhotos pica quem está na área.
legend-lore|Lendas e Histórias|Legend Lore|5|adv|10 minutos|Pessoal|VSM|Instantânea||bcw|Revela o que se conta sobre uma pessoa, um lugar ou um objeto.
mass-cure-wounds|Curar Ferimentos em Massa|Mass Cure Wounds|5|evo|A|18 m|VS|Instantânea||bcd|Até seis criaturas numa área recuperam PV.
mislead|Despistar|Mislead|5|ilu|A|Pessoal|S|1 hora|c|bw|Você fica invisível e deixa uma cópia ilusória no lugar.
modify-memory|Modificar Memória|Modify Memory|5|enc|A|9 m|VS|1 minuto|c|bw|Muda a lembrança que o alvo tem de um acontecimento.
passwall|Criar Passagem|Passwall|5|tra|A|9 m|VSM|1 hora||w|Abre uma passagem numa parede de madeira, pedra ou gesso.
planar-binding|Prisão Planar|Planar Binding|5|abj|1 hora|18 m|VSM|24 horas||bcdw|Obriga uma criatura de outro plano a servi-lo.
raise-dead|Reviver os Mortos|Raise Dead|5|nec|1 hora|Toque|VSM|Instantânea||bcp|Traz de volta quem morreu há até dez dias.
reincarnate|Reencarnação|Reincarnate|5|tra|1 hora|Toque|VSM|Instantânea||d|Devolve a vida num corpo novo, talvez de outra raça.
scrying|Vidência|Scrying|5|adv|10 minutos|Pessoal|VSM|10 minutos|c|bcdkw|Vê e ouve uma criatura em qualquer lugar do plano.
seeming|Similaridade|Seeming|5|ilu|A|9 m|VS|8 horas||bsw|Muda a aparência de várias criaturas.
telekinesis|Telecinesia|Telekinesis|5|tra|A|18 m|VS|10 minutos|c|sw|Move criaturas e objetos com a mente.
telepathic-bond|Elo Telepático|Telepathic Bond|5|adv|A|9 m|VSM|1 hora|r|w|Liga a mente de até oito criaturas.
teleportation-circle|Círculo de Teletransporte|Teleportation Circle|5|con|1 minuto|3 m|VM|1 rodada||bsw|Abre um portal para um círculo permanente conhecido.
tree-stride|Caminhar em Árvores|Tree Stride|5|con|A|Pessoal|VS|1 minuto|c|dr|Entra numa árvore e sai por outra próxima.
wall-of-force|Muralha de Energia|Wall of Force|5|evo|A|36 m|VSM|10 minutos|c|w|Uma parede invisível que nada atravessa.
wall-of-stone|Muralha de Pedra|Wall of Stone|5|evo|A|36 m|VSM|10 minutos|c|dsw|Ergue uma parede de pedra, que fica de vez se a concentração durar.
blade-barrier|Barreira de Lâminas|Blade Barrier|6|evo|A|27 m|VS|10 minutos|c|c|Uma parede de lâminas girando corta quem passa.
chain-lightning|Corrente de Relâmpagos|Chain Lightning|6|evo|A|45 m|VSM|Instantânea||sw|Um raio salta do primeiro alvo para mais três.
circle-of-death|Círculo da Morte|Circle of Death|6|nec|A|45 m|VSM|Instantânea||skw|Energia negativa se espalha numa esfera de 18 m.
conjure-fey|Conjurar Fada|Conjure Fey|6|con|1 minuto|27 m|VS|1 hora|c|dk|Uma fada aparece e luta ao seu lado.
contingency|Contingência|Contingency|6|evo|10 minutos|Pessoal|VSM|10 dias||w|Deixa uma magia pronta para disparar numa condição.
create-undead|Criar Mortos-Vivos|Create Undead|6|nec|1 minuto|3 m|VSM|Instantânea||ckw|Ergue carniçais sob o seu comando.
disintegrate|Desintegrar|Disintegrate|6|tra|A|18 m|VSM|Instantânea||sw|Um raio verde que reduz o alvo a pó se o derrubar.
eyebite|Olhar Penetrante|Eyebite|6|nec|A|Pessoal|VS|1 minuto|c|bskw|A cada turno, seu olhar adormece, apavora ou adoece.
find-the-path|Encontrar o Caminho|Find the Path|6|adv|1 minuto|Pessoal|VSM|1 dia|c|bcd|Você sabe o caminho mais curto até um lugar.
flesh-to-stone|Carne para Pedra|Flesh to Stone|6|tra|A|18 m|VSM|1 minuto|c|kw|O alvo vira pedra aos poucos.
forbiddance|Proibição|Forbiddance|6|abj|10 minutos|Toque|VSM|1 dia|r|c|Bloqueia teletransporte e fere certas criaturas numa área.
freezing-sphere|Esfera Congelante|Freezing Sphere|6|evo|A|90 m|VSM|Instantânea||w|Uma esfera de frio explode e congela a água.
globe-of-invulnerability|Globo de Invulnerabilidade|Globe of Invulnerability|6|abj|A|Pessoal (raio de 3 m)|VSM|1 minuto|c|sw|Magias de 5º círculo ou menos não entram na barreira.
guards-and-wards|Guardar e Proteger|Guards and Wards|6|abj|10 minutos|Toque|VSM|24 horas||bw|Protege um prédio com névoa, portas trancadas e ilusões.
harm|Ferimento|Harm|6|nec|A|18 m|VS|Instantânea||c|Uma doença virulenta fere e reduz os PV máximos.
heal|Cura Completa|Heal|6|evo|A|18 m|VS|Instantânea||cd|Devolve 70 PV e acaba com cegueira, surdez e doenças.
heroes-feast|Banquete de Heróis|Heroes' Feast|6|con|10 minutos|9 m|VSM|Instantânea||cd|Um banquete que cura e protege quem come.
instant-summons|Convocação Instantânea|Instant Summons|6|con|1 minuto|Toque|VSM|Até ser dissipada|r|w|Marca um objeto para chamá-lo à mão depois.
irresistible-dance|Dança Irresistível|Irresistible Dance|6|enc|A|9 m|V|1 minuto|c|bw|O alvo dança sem parar e não consegue se defender.
magic-jar|Recipiente Arcano|Magic Jar|6|nec|1 minuto|Pessoal|VSM|Até ser dissipada||w|Sua alma passa a um recipiente e pode tomar outros corpos.
mass-suggestion|Sugestão em Massa|Mass Suggestion|6|enc|A|18 m|VM|24 horas||bskw|Até doze criaturas seguem uma sugestão.
move-earth|Mover Terra|Move Earth|6|tra|A|36 m|VSM|2 horas|c|dsw|Remodela a terra de uma área.
planar-ally|Aliado Planar|Planar Ally|6|con|10 minutos|18 m|VS|Instantânea||c|Pede ajuda a uma criatura enviada pela sua divindade.
programmed-illusion|Ilusão Programada|Programmed Illusion|6|ilu|A|36 m|VSM|Até ser dissipada||bw|Uma ilusão que se ativa numa condição.
sunbeam|Raio de Sol|Sunbeam|6|evo|A|Pessoal (linha de 18 m)|VSM|1 minuto|c|dsw|Um feixe de sol fere e cega; pode repetir a cada turno.
transport-via-plants|Transporte pelas Plantas|Transport via Plants|6|con|A|3 m|VS|1 rodada||d|Liga uma planta a outra distante, como um portal.
true-seeing|Visão da Verdade|True Seeing|6|adv|A|Toque|VSM|1 hora||bcskw|O alvo vê através de ilusões, do escuro e do invisível.
wall-of-ice|Muralha de Gelo|Wall of Ice|6|evo|A|36 m|VSM|10 minutos|c|w|Uma parede de gelo que fere ao surgir e ao ser atravessada.
wall-of-thorns|Muralha de Espinhos|Wall of Thorns|6|con|A|36 m|VSM|10 minutos|c|d|Uma parede de espinhos que fere quem entra.
wind-walk|Caminhar no Vento|Wind Walk|6|tra|1 minuto|9 m|VSM|8 horas||d|Você e aliados viram névoa e voam depressa.
word-of-recall|Palavra de Retorno|Word of Recall|6|con|A|1,5 m|V|Instantânea||c|Leva você e aliados de volta a um santuário.
arcane-sword|Espada Arcana|Arcane Sword|7|evo|A|18 m|VSM|1 minuto|c|bw|Uma espada de força ataca onde você mandar.
delayed-blast-fireball|Bola de Fogo Controlável|Delayed Blast Fireball|7|evo|A|45 m|VSM|1 minuto|c|sw|Uma bola de fogo que fica mais forte enquanto espera para explodir.
divine-word|Palavra Divina|Divine Word|7|evo|B|9 m|V|Instantânea||c|Uma palavra de poder que atordoa, cega ou mata conforme os PV.
etherealness|Forma Etérea|Etherealness|7|tra|A|Pessoal|VS|8 horas||bcskw|Você entra no Plano Etéreo.
finger-of-death|Dedo da Morte|Finger of Death|7|nec|A|18 m|VS|Instantânea||skw|Energia negativa fere; quem morre vira zumbi sob seu comando.
fire-storm|Tempestade de Fogo|Fire Storm|7|evo|A|45 m|VS|Instantânea||cds|Uma tempestade de chamas em vários cubos à sua escolha.
forcecage|Jaula de Força|Forcecage|7|evo|A|30 m|VSM|1 hora||bkw|Uma prisão de força em forma de jaula ou caixa.
magnificent-mansion|Mansão Magnífica|Magnificent Mansion|7|con|1 minuto|90 m|VSM|24 horas||bw|Uma mansão extradimensional com criados.
mirage-arcane|Miragem|Mirage Arcane|7|ilu|10 minutos|Visão|VS|10 dias||bdw|Muda a aparência, o som e o toque de uma área enorme.
plane-shift|Mudança de Plano|Plane Shift|7|con|A|Toque|VSM|Instantânea||cdskw|Leva você e aliados a outro plano.
prismatic-spray|Spray Prismático|Prismatic Spray|7|evo|A|Pessoal (cone de 18 m)|VS|Instantânea||sw|Raios de sete cores, cada um com um efeito.
project-image|Projetar Imagem|Project Image|7|ilu|A|800 km|VSM|1 dia|c|bw|Uma cópia ilusória de você que fala e age à distância.
regenerate|Regeneração|Regenerate|7|tra|1 minuto|Toque|VSM|1 hora||bcd|Cura e faz membros perdidos crescerem de novo.
resurrection|Ressurreição|Resurrection|7|nec|1 hora|Toque|VSM|Instantânea||bc|Traz de volta quem morreu há até um século.
reverse-gravity|Inverter a Gravidade|Reverse Gravity|7|tra|A|30 m|VSM|1 minuto|c|dsw|A gravidade se inverte num cilindro.
sequester|Isolamento|Sequester|7|tra|A|Toque|VSM|Até ser dissipada||w|Esconde uma criatura ou objeto de toda adivinhação.
simulacrum|Simulacro|Simulacrum|7|ilu|12 horas|Toque|VSM|Até ser dissipada||w|Cria uma cópia de neve de uma criatura, que obedece a você.
symbol|Símbolo|Symbol|7|abj|1 minuto|Toque|VSM|Até ser dissipada||bcw|Uma runa que dispara um efeito terrível ao ser ativada.
teleport|Teletransporte|Teleport|7|con|A|3 m|V|Instantânea||bsw|Leva você e aliados a um lugar distante no mesmo plano.
animal-shapes|Formas Animais|Animal Shapes|8|tra|A|9 m|VS|24 horas|c|d|Transforma aliados em feras.
antimagic-field|Campo Antimagia|Antimagic Field|8|abj|A|Pessoal (raio de 3 m)|VSM|1 hora|c|cw|Nenhuma magia funciona perto de você.
antipathy-sympathy|Antipatia/Simpatia|Antipathy/Sympathy|8|enc|1 hora|18 m|VSM|10 dias||dw|Um lugar ou objeto atrai ou repele certas criaturas.
clone|Clone|Clone|8|nec|1 hora|Toque|VSM|Instantânea||w|Prepara um corpo novo, para onde a alma vai depois da morte.
control-weather|Controlar o Clima|Control Weather|8|tra|10 minutos|Pessoal (raio de 7,5 km)|VSM|8 horas|c|cdw|Muda o clima ao seu redor.
demiplane|Semiplano|Demiplane|8|con|A|18 m|S|1 hora||kw|Abre uma porta para um espaço vazio em outro plano.
dominate-monster|Dominar Monstro|Dominate Monster|8|enc|A|18 m|VS|1 hora|c|bskw|Você controla qualquer criatura.
earthquake|Terremoto|Earthquake|8|evo|A|150 m|VSM|1 minuto|c|cds|Um tremor violento abre fendas e derruba construções.
feeblemind|Enfraquecer o Intelecto|Feeblemind|8|enc|A|45 m|VSM|Instantânea||bdkw|Fere a mente e reduz Inteligência e Carisma a 1.
glibness|Lábia|Glibness|8|tra|A|Pessoal|V|1 hora||bk|Suas mentiras convencem, e magias não as revelam.
holy-aura|Aura Sagrada|Holy Aura|8|abj|A|Pessoal|VSM|1 minuto|c|c|Luz divina protege os aliados e cega os mortos-vivos que os golpeiam.
incendiary-cloud|Nuvem Incendiária|Incendiary Cloud|8|con|A|45 m|VS|1 minuto|c|sw|Uma nuvem de brasas que queima e se move.
maze|Labirinto|Maze|8|con|A|18 m|VS|10 minutos|c|w|Prende o alvo num labirinto em outro plano.
mind-blank|Mente em Branco|Mind Blank|8|abj|A|Toque|VS|24 horas||bw|Protege a mente contra leitura, adivinhação e encantos.
power-word-stun|Palavra de Poder: Atordoar|Power Word Stun|8|enc|A|18 m|V|Instantânea||bskw|Atordoa quem tiver 150 PV ou menos.
sunburst|Explosão Solar|Sunburst|8|evo|A|45 m|VSM|Instantânea||dsw|Uma explosão de sol fere e cega numa esfera de 18 m.
telepathy|Telepatia|Telepathy|8|evo|A|Ilimitado|VSM|24 horas||w|Liga sua mente à de alguém conhecido, a qualquer distância.
astral-projection|Projeção Astral|Astral Projection|9|nec|1 hora|3 m|VSM|Especial||ckw|Vocês viajam ao Plano Astral, deixando o corpo para trás.
foresight|Presciência|Foresight|9|adv|1 minuto|Toque|VSM|8 horas||bdkw|O alvo não é surpreendido e tem vantagem em quase tudo.
gate|Portal|Gate|9|con|A|18 m|VSM|1 minuto|c|csw|Abre um portal para outro plano.
imprisonment|Aprisionamento|Imprisonment|9|abj|1 minuto|9 m|VSM|Até ser dissipada||kw|Prende uma criatura para sempre, do jeito que você escolher.
mass-heal|Cura em Massa|Mass Heal|9|evo|A|18 m|VS|Instantânea||c|Divide até 700 PV de cura entre criaturas à vista.
meteor-swarm|Chuva de Meteoros|Meteor Swarm|9|evo|A|1,5 km|VS|Instantânea||sw|Quatro meteoros explodem em esferas de fogo.
power-word-kill|Palavra de Poder: Matar|Power Word Kill|9|enc|A|18 m|V|Instantânea||bskw|Mata na hora quem tiver 100 PV ou menos.
prismatic-wall|Muralha Prismática|Prismatic Wall|9|abj|A|18 m|VS|10 minutos||w|Uma parede de sete camadas coloridas, cada uma com um efeito.
shapechange|Mudar de Forma|Shapechange|9|tra|A|Pessoal|VSM|1 hora|c|dw|Você assume a forma de outra criatura.
storm-of-vengeance|Tempestade da Vingança|Storm of Vengeance|9|con|A|Visão|VS|1 minuto|c|d|Uma tempestade enorme que muda a cada rodada.
time-stop|Parar o Tempo|Time Stop|9|tra|A|Pessoal|V|Instantânea||sw|O tempo para, e você age vários turnos seguidos.
true-polymorph|Metamorfose Verdadeira|True Polymorph|9|tra|A|9 m|VSM|1 hora|c|bkw|Transforma criatura em objeto ou objeto em criatura, e pode ficar de vez.
true-resurrection|Ressurreição Verdadeira|True Resurrection|9|nec|1 hora|Toque|VSM|Instantânea||cd|Traz de volta quem morreu há até dois séculos, com corpo novo.
weird|Pesadelo Coletivo|Weird|9|ilu|A|36 m|VS|1 minuto|c|w|Os piores medos de várias criaturas ganham forma.
wish|Desejo|Wish|9|con|A|Pessoal|V|Instantânea||sw|A magia mais poderosa: copia outra ou muda a realidade, com riscos.
`;
/**
 * Conta das magias que rolam: id|modo|resistência|dados|tipo|soma o modificador|truque|acima.
 * Modo: ac ataque corpo a corpo, ad ataque à distância, rs resistência, cu cura,
 * au acerta sempre (Mísseis Mágicos, Esquentar Metal). Resistência: 0 FOR … 5 CAR.
 */
const rollData = `
acid-splash|rs|1|1d6|ácido|0|dados|
chill-touch|ad||1d8|necrótico|0|dados|
eldritch-blast|ad||1d10|força|0|raios|
fire-bolt|ad||1d10|fogo|0|dados|
poison-spray|rs|2|1d12|veneno|0|dados|
produce-flame|ad||1d8|fogo|0|dados|
ray-of-frost|ad||1d8|frio|0|dados|
sacred-flame|rs|1|1d8|radiante|0|dados|
shocking-grasp|ac||1d8|elétrico|0|dados|
vicious-mockery|rs|4|1d4|psíquico|0|dados|
burning-hands|rs|1|3d6|fogo|0||1d6
cure-wounds|cu||1d8||1||1d8
guiding-bolt|ad||4d6|radiante|0||1d6
healing-word|cu||1d4||1||1d4
hellish-rebuke|rs|1|2d10|fogo|0||1d10
inflict-wounds|ac||3d10|necrótico|0||1d10
magic-missile|au||3d4+3|força|0||1d4+1
thunderwave|rs|2|2d8|trovejante|0||1d8
acid-arrow|ad||4d10|ácido|0||1d10
flame-blade|ac||3d6|fogo|0||
flaming-sphere|rs|1|2d6|fogo|0||1d6
heat-metal|au||2d8|fogo|0||1d8
moonbeam|rs|2|2d10|radiante|0||1d10
prayer-of-healing|cu||2d8||1||1d8
scorching-ray|ad||2d6|fogo|0||1 raio
shatter|rs|2|3d8|trovejante|0||1d8
spiritual-weapon|ac||1d8|força|1||
call-lightning|rs|1|3d10|elétrico|0||1d10
fireball|rs|1|8d6|fogo|0||1d6
lightning-bolt|rs|1|8d6|elétrico|0||1d6
mass-healing-word|cu||1d4||1||1d4
spirit-guardians|rs|4|3d8|radiante|0||1d8
vampiric-touch|ac||3d6|necrótico|0||1d6
wind-wall|rs|0|3d8|concussão|0||
blight|rs|2|8d8|necrótico|0||1d8
phantasmal-killer|rs|4|4d10|psíquico|0||1d10
wall-of-fire|rs|1|5d8|fogo|0||1d8
cloudkill|rs|2|5d8|veneno|0||1d8
cone-of-cold|rs|2|8d8|frio|0||1d8
flame-strike|rs|1|4d6+4d6|fogo e radiante|0||1d6
insect-plague|rs|2|4d10|perfurante|0||1d10
mass-cure-wounds|cu||3d8||1||1d8
blade-barrier|rs|1|6d10|cortante|0||
chain-lightning|rs|1|10d8|elétrico|0||
circle-of-death|rs|2|8d6|necrótico|0||2d6
disintegrate|rs|1|10d6+40|força|0||3d6
freezing-sphere|rs|2|10d6|frio|0||1d6
harm|rs|2|14d6|necrótico|0||
sunbeam|rs|2|6d8|radiante|0||
wall-of-ice|rs|1|10d6|frio|0||2d6
wall-of-thorns|rs|1|7d8|perfurante|0||1d8
arcane-sword|ac||3d10|força|0||
delayed-blast-fireball|rs|1|12d6|fogo|0||1d6
finger-of-death|rs|2|7d8+30|necrótico|0||
fire-storm|rs|1|7d10|fogo|0||
feeblemind|rs|3|4d6|psíquico|0||
incendiary-cloud|rs|1|10d8|fogo|0||
sunburst|rs|2|12d6|radiante|0||
meteor-swarm|rs|1|20d6+20d6|fogo e concussão|0||
weird|rs|4|4d10|psíquico|0||
`;
const modes: Record<string, SpellMode> = {
  ac: "ataque_corpo",
  ad: "ataque_distancia",
  rs: "resistencia",
  cu: "cura",
  au: "automatico",
};
export const rolls: Record<string, SpellRoll> = Object.fromEntries(
  rollData
    .trim()
    .split("\n")
    .map((line) => {
      const [id, mode, save, dice, type, mod, scale, up] = line.split("|");
      return [
        id,
        {
          mode: modes[mode],
          save: save === "" ? null : Number(save),
          dice,
          damage_type: type || null,
          add_mod: mod === "1",
          cantrip_scale: (scale || null) as SpellRoll["cantrip_scale"],
          upcast_dice: up || null,
        },
      ];
    }),
);
export const spells: Spell[] = data
  .trim()
  .split("\n")
  .map((line) => {
    const [
      id,
      name,
      en,
      level,
      school,
      time,
      range,
      comp,
      duration,
      flags,
      cls,
      summary,
    ] = line.split("|");
    return {
      id,
      name,
      en,
      level: Number(level),
      school: schools[school] ?? school,
      time: times[time] ?? time,
      range,
      components: comp.split("").join(", "),
      duration,
      concentration: flags.includes("c"),
      ritual: flags.includes("r"),
      classes: cls.split("").map((c) => classCodes[c]),
      summary,
      roll: rolls[id] ?? null,
    };
  });
export const spellById = (id: string) => spells.find((s) => s.id === id);
