# Histórico de versões

Versões anteriores estão no `README.md` e nos relatórios em `docs/`.

## V0.31.0 — Mochila, Mercado, ficha automática e dados na mesa

Reúne os ciclos 20 a 23, publicados juntos.

- No menu e no Salão, "Boatos" passa a se chamar "Mural".

### Dados na mesa: rolagem pela ficha, efeitos e animação

- **Rolar pela ficha na mesa:** atributos, perícias, resistências, iniciativa, armas equipadas e magias viram botões. Tocar pergunta "Normal · Vantagem · Desvantagem" e o servidor soma o que a ficha dá.
- **A conta numa linha:** "1d20 (14) + 5 DES + 2 prof + 1d4 Bênção (3) = 22", com "Crítico!" e "Falha crítica" escritos e em cor.
- **Vantagem e desvantagem da regra:** condições, armadura sem proficiência e armadura pesada na Furtividade entram sozinhas; as duas juntas viram normal.
- **Dano depois do ataque,** com o crítico dobrando os dados. Magias de resistência e de cura rolam o dano ou a cura, com o círculo acima.
- **Efeitos entre personagens:** Bênção, Orientação, Escudo da Fé e Resistência, e um efeito livre do mestre. Aparecem no boneco e na ficha, com quem aplicou.
- **Animação dos dados,** que dá para desligar. Com movimento reduzido, o número só aparece.
- Interruptor `vtt_rolls`, ligado na migração do ciclo 23.

### Ficha automática com as listas do SRD

- **Ficha guiada:** perícias e resistências com contadores pela classe, proficiências em listas já preenchidas, conta da CA sem armadura, estilo de luta e atributo de conjuração.
- **Magias:** só a lista da classe e os círculos ao alcance, com busca, filtros e contadores ("Truques 3/3", "Conhecidas", "No grimório", "Preparadas").
- **Ataques prontos:** das armas equipadas e das magias que rolam, com acerto, CD e dano calculados.
- **Espaços de magia e preparadas na ficha,** gravados na hora, sem revisão. "Descanso longo" zera os espaços.
- **Assistente:** passo "Magias" para quem conjura no 1º nível. **Subir de nível:** "Magias novas".
- O texto antigo fica em "Anotações da versão anterior", recolhido.
- Atribuição do SRD 5.1 em português, com o original em inglês.
- Interruptor `sheet_build`, ligado na migração do ciclo 22.

### Mercado: venda, raridade e itens mágicos

- **Abas no Mercado:** Equipamento, Itens mágicos (por tipo, raridade e sintonia) e Vender.
- **Raridade escrita e com cor,** com contraste acima de 7:1.
- **Vender ao balcão por 50%** do que foi pago (ou do catálogo, se foi presente). O que está no corpo não se vende; compra no prazo aparece como "Devolver" pelo valor cheio.
- **Extrato e mochila** mostram a venda.
- **Administração:** importar itens do SRD 5.1 (armas, armaduras, equipamento, consumíveis e mais de 120 itens mágicos), com preço sugerido e efeito pronto.
- Atribuição do SRD 5.1 na Biblioteca.
- Interruptor `sell`, ligado na migração do ciclo 21.

### Mochila: equipado, consumível e descarte

- **Equipado, Na mochila e Usados,** separados por linha. O que está no corpo mostra o bônus, e a CA vem com a conta ("CA 18 = Cota de malha 16 + Escudo 2").
- **Uso infinito:** só consumível tem "Usar". Armas, armaduras e itens mágicos se equipam.
- **Uma armadura e um escudo por vez,** e até 3 itens sintonizados.
- **Descartar:** o item some da mochila e o ouro não volta.
- **Mercado:** raridade, marca de item mágico e o efeito do item.
- **Administração:** regras de uso de cada item, com listas e caixas de marcar.
- Interruptor `gear`, ligado na migração do ciclo 20.

## V0.30.0 — Ouro do mestre, Biblioteca do Super ADM e Mural de Boatos

- **Encerrar contrato:** PEG e ouro sempre à mostra. Preencher a recompensa de quem ainda não foi marcado já marca Presente; de quem está Ausente, a tela avisa que ausente não recebe nada. Antes do início, o aviso diz a data em que o encerramento destrava.
- **Lançamento manual:** ADM e Super ADM dão ou tiram ouro e PEG de qualquer personagem fora de sessão, com motivo. O jogador recebe a mensagem, e o lançamento entra no extrato. Nunca deixa saldo negativo nem faz o nível descer; ninguém lança no próprio personagem.
- **Biblioteca:** só o Super ADM cria e edita verbetes. A ADM continua lendo.
- **Mural de Boatos:** bilhetes de pergaminho pregados na madeira da taverna, com o nome de quem contou e o carimbo do Super ADM em "Confirmado" e "Contestado".
- Migração do ciclo 19 (`20261228212249`), sem interruptor. Sem ela, o lançamento manual não aparece e os bilhetes ficam sem o nome do autor.

## V0.29.0 — Música da taverna

Sem mudança no banco.
- **Música ambiente:** botão "Música da taverna" no cabeçalho, com Tocar/Pausar, volume e as camadas Lareira, Burburinho e Batida. Lo-fi de taverna para estudar ou conversar.
- **Feita no navegador:** acordes, baixo, batida, chiado de vinil, lareira e conversa ao fundo são compostos na hora, sem arquivo de áudio, sem licença e sem nada baixado.
- **Sempre começa parada.** O volume e as camadas ficam guardados no aparelho.
- **Continua tocando** ao trocar de tela. Na mesa, desce sozinha para 35% do volume e volta ao sair; ali o botão aparece no canto enquanto ela toca.
- **Pausar** desliga o áudio depois de um fade de 1,5 s, para não gastar processador.

## V0.25.0 — Mesa virtual: arrastar e marcar

- **Arrastar:** o boneco vai até onde for solto, com mouse, dedo ou caneta. Tocar numa casa não move mais. Soltar fora do mapa ou apertar Esc cancela.
- **Distância na hora:** linha do caminho, metros e casas, com aviso quando passa do deslocamento da ficha. O aviso não impede: quem decide é o mestre.
- **Pontos no caminho:** Espaço durante o arraste, ou "Marcar ponto" nas setas.
- **Setas:** tocar no boneco, ou usar o teclado, move casa a casa e só confirma no fim.
- **Marcar:** cada pessoa deixa uma marcação que todos na mesa veem por 5 minutos. O mestre limpa todas.
- **Régua:** também por arraste.
- Marcações na migração do ciclo 18. Sem ela, a ferramenta não aparece.

## V0.24.0 — Regras do mestre e da administração

- **Remarcar:** o mestre muda a data de um contrato com inscritos ou fila, com motivo e aviso a todos. Quem já estava inscrito cancela até o início, com o crédito de volta.
- **Sem duas mesas:** o mestre não abre dois contratos no mesmo horário.
- **Recompensa errada:** ADM e Super ADM corrigem PEG e ouro, com motivo no extrato e aviso ao jogador.
- **Mercado:** ADM e Super ADM mudam nome e preço de um item. Compras já feitas guardam o nome e o preço do dia.
- **Contas:** o ADM cria conta de jogador, sem ver a lista de contas nem mudar cargos.
- Interruptores `reschedule`, `gm_no_overlap`, `reward_fix` e `item_edit`, na migração do ciclo 17.

## V0.23.0 — Inscritos do contrato e telas sem caixas

Sem mudança no banco.
- **Mestre:** "Gerenciar contrato" mostra quem se inscreveu, com nível, PV, CA e situação da ficha. "Ver ficha" abre a ficha só para leitura.
- **Jogador:** Boatos, Crônicas, Biblioteca, editor da ficha e "Sua próxima mesa" com linha e ornamento no lugar de caixas.
- **Acertos:** números da ficha alinhados, botões com pelo menos 44 px e, no Salão, "Personagens" fora da sombra da próxima mesa e locais sem se sobrepor em telas baixas ou estreitas.

## V0.22.1 — Telas menos quadradas

Só aparência; nenhuma regra muda.
- **Ficha:** números em duas faixas e seções separadas por linha e ornamento, no lugar das caixas.
- **Salão no celular:** os seis lugares viram uma lista.
- **Perfil:** assinatura sem caixa e sem título repetido.

## V0.22.0 — Última revisão do jogador e denúncia

### Conversa do contrato com denúncia
- Quem participa do contrato conversa com a mesa. A tela avisa que a administração só lê a conversa se alguém a denunciar.
- **Denunciar** a conversa ou uma mensagem abre um chamado. A administração lê só aquela conversa, enquanto o chamado estiver aberto, e cada leitura fica registrada com nome e hora.
- Quem participou da mesa não atende a denúncia, mesmo sendo ADM, e os participantes não ficam sabendo quem denunciou.
- Interruptores `contract_chat` e `chat_complaints` (migração `20261225183423`).

### Avisos ao jogador
Migração `20261225183703`, sem interruptor.
- O cancelamento do contrato traz o motivo e diz se o crédito voltou.
- Fila encerrada, ajuste de crédito e mudança de plano avisam. O aviso de vaga não se repete enquanto o anterior não foi lido.
- Cada conta cria até 10 boatos e 10 personagens em 24 horas.

### Telas do jogador
- Cancelar uma reserva feita em outro mês avisa, antes de confirmar, que o crédito não volta.
- O choque de horário aparece antes da reserva.
- Voltar à aba atualiza ouro, PEG e créditos.
- Falha de conexão aparece em português, com "Tentar de novo" e sem valores falsos.
- Conta sem plano é informada disso e encontra o caminho do suporte.
- "Entrar na mesa" fica em destaque, longe do cancelamento.
- Cada compra leva uma chave de envio. A proteção contra compra repetida só vale depois da migração do ciclo 14, ainda não aplicada.
- A sessão só nasce do login.

## V0.21.0 — Ciclo 12, primeira etapa do mestre

Só telas da Sala dos Mestres; o banco não muda.
- **Duplicar contrato:** qualquer contrato próprio, inclusive encerrado ou cancelado, abre a publicação já preenchida e sem data. Nada é publicado sem confirmar, e o link da chamada não é copiado.
- **Horário de Brasília:** publicar e editar valem como Brasília, em qualquer aparelho.
- **Mesas no mesmo horário:** aviso com título e hora, sem impedir.
- **Rascunho do encerramento:** presença, recompensa e relatório sobrevivem a recarga e falha de rede, na mesma aba. Se a lista de inscritos mudou, a tela diz quem entrou e quem saiu.

## V0.20.0 — Ciclo 10, promoções

### Promoções do mercado
Ligado em 25/12/2026, com o ok do Guilherme (interruptor `promotions`, migração `20261225152412`).
- **Mercado:** o item em promoção mostra o preço cheio riscado, o desconto e até quando vale. O preço muda na hora em que o prazo vira, pela hora do servidor. Se mudar com a confirmação aberta, a pessoa marca que aceita o preço novo antes de comprar.
- Vale o maior desconto entre a promoção e o permanente, sem somar.
- Se as promoções não puderem ser consultadas, o mercado explica e segura as compras até conseguir.
- **Administração:** em "Promoções do mercado", criar com prévia do preço, ver ativas, agendadas e encerradas, e encerrar antes do prazo. Horários de Brasília.

### Ajustes nas mensagens, também desligadas
- Mensagem só com espaços ou sinais invisíveis não é enviada.
- O que outra pessoa apagou some também das páginas antigas já abertas.
- O mestre que perdeu o cargo não recebe mais aviso da conversa.

Com tudo desligado, a única diferença é que o mercado confere os interruptores do banco também depois de cada compra.

## V0.19.0 — Ciclo 9, mensagens

### Mensagens
O suporte (`support`) foi ligado em 25/12/2026, com o ok do Guilherme. A conversa (`contract_chat`) só aparece quando ele mandar ligar (migração `20261225152206`, já no banco).
- **Conversa do contrato** (`contract_chat`): o mestre e quem tem reserva conversam no detalhe do contrato. Depois do encerramento, só leitura. A Sala dos Mestres leva até ela.
- **Suporte** (`support`): o membro abre um chamado pelo Perfil, acompanha, responde e encerra. ADM e Super ADM atendem na Administração, em "Chamados de suporte". O aviso em Mensagens leva até lá.
- Nas duas, o rascunho fica guardado na aba, repetir um envio não duplica, e quem escreveu pode apagar.

Com tudo desligado, a única diferença é que a Administração pergunta ao banco, uma vez, se o suporte está ligado.

## V0.18.0 — Ciclo 8, a jornada do jogador

### Jogador
- Página "Como funciona": planos, créditos, reserva, fila, presença, PEG e níveis.
- Passos do primeiro acesso no Salão, que somem quando cumpridos.
- "Já joguei" no mural, com presença e recompensa das suas mesas.
- Adicionar a sessão à agenda, e "horário de Brasília" onde a hora decide algo.
- A confirmação da reserva diz até quando dá para cancelar e que a falta perde o crédito.
- Mensagens, contratos e fila se atualizam ao voltar para a aba.
- Avisos gerais abrem o contrato.

### Pronto e desligado
Desistência tardia, cancelamento em 24 horas, link da chamada, conflito de horário, nomes na mesa, item usado, PV atuais sem nova revisão, e regulamento com aceite. Dependem da migração `20261225134935` e do interruptor de cada um.

## V0.17.1 — Mesa virtual mais rápida

- O personagem anda no mapa no momento do clique; se o servidor recusar, ele volta e a mesa avisa.
- O movimento dos outros aparece em 1 a 2 segundos, mais o tempo da rede. Antes eram até 5.
- Dá para mover de novo sem esperar o movimento anterior terminar.
- Falha de rede mostra o aviso sem apagar o mapa, e nenhuma ação espera mais de 15 segundos.

Sem mudança no banco.

## V0.17.0 — Ciclo 7, personagem

### Jogador
- Assistente de criação em seis passos, com raças, classes e perícias do SRD 5.1 em português. A ficha já sai pronta para reservar; "Preencher à mão" continua.
- Ao subir de nível, a ficha mostra o que mudou e aplica o aumento de atributo.
- Bônus de raça entra nas contas, inclusive em personagem que já existe.
- O comentário de quem revisou aparece na ficha e na mensagem.
- Aviso quando recebe falta, com o caminho para pedir correção.
- Página de créditos, com a atribuição do SRD 5.1.

### Staff
- Comentário opcional ao aprovar ou pedir ajustes na ficha.

Depende da migração `20261225131122`. Sem ela, a criação usa o formulário anterior.

## V0.16.0 — Ciclo 6, economia

- Extrato de ouro e PEG na ficha: cada mudança com motivo, data e saldo. Começa no dia em que a migração entrar; o passado não é reconstruído.
- "Compras recentes" também no Mercado.
- Devolução de compra em até 24 horas, pronta e **desligada**.
- Interruptores no banco (`private.guild_features`) para funções prontas que esperam aprovação.

O extrato depende da migração `20261225124603`. Sem ela, a seção não aparece.

## V0.15.0 — Ciclo 5, o mural

### Jogador
- Contratos em uma trilha, separados por semana, com a sinopse no lugar das capas.
- Cada contrato mostra o nível da sessão e quem pode entrar: de um nível abaixo a um acima.
- Para reservar, a ficha precisa dos PV máximos e atuais. O aviso leva direto ao campo; a aprovação não é exigida.
- Encerrados mostram o ano quando não é o atual.

### Staff
- O mestre escolhe o nível da sessão. Contrato antigo pode continuar com a faixa.
- ADM e Super ADM corrigem falta lançada por engano: vira presença sem recompensa, com motivo registrado.

Nível, ficha pronta e correção dependem da migração `20261225002948`. Sem ela, o mural usa a faixa de nível, como antes.

## V0.14.0 — Ciclo 4

- O mestre marca quem esteve presente. Presente pode receber 0 PEG e ouro; ausente não recebe nada.
- Administração registra o plano, a situação e o vencimento de cada jogador, com destaque para quem está sem plano.
- Créditos do mês gerados a partir do plano ativo, uma vez por mês, sem mudar lançamento manual.
- ADM e Super ADM cancelam a sessão que não aconteceu, com motivo. Volta só o crédito gasto no mês corrente.
- Super ADM sem autenticador é levado ao cadastro quando a exigência estiver ligada; até lá, vê um aviso.
- Dependem da migração `20261224234214`: créditos automáticos, presença com 0 PEG e cancelamento de sessão vencida. A exigência do autenticador depende da `20261225120000`.

## V0.13.3 — Ciclo 3

- Quem está com o relógio do aparelho muito adiantado consegue entrar. Antes, o portal não abria e repetia chamadas ao servidor sem parar.
- O registro de acessos mostra o cargo antigo e o novo.
- O último Super ADM não pode ser rebaixado, nem em trocas simultâneas.
- As duas últimas dependem da migração `20261224234106`; o cargo antigo e o novo dependem também da Edge Function `guild-accounts`, publicada à parte.

## V0.13.2 — Ciclo 2

### Jogador
- O rascunho também é preservado quando a internet cai por mais tempo que a validade do login.
- Falha de conexão no Salão mostra "Tentar novamente", e não "Crie seu primeiro personagem".
- Botões e links com pelo menos 44 px de área de toque.

### Staff
- Gestão de acessos utilizável no celular; "Senha" e "Cargo" levam ao formulário.
- Créditos e estoque alterados por outra pessoa durante a edição são recusados com aviso, depois que a migração for aplicada.

### Técnico
- Um título principal por página; diálogos devolvem o foco ao botão de origem.
- O modo de teste segue as regras do servidor em créditos, ofertas, contratos e cancelamento.
- Migração não aplicada: conferência de saldo e estoque, e conta suspensa sem alterar o próprio nome.
- `package.json` e rodapé com a mesma versão, conferida por teste.

## V0.13.1 — Ciclo 1

### Jogador
- A renovação automática do login não apaga mais o que estava sendo digitado.
- Quem está na lista de espera consegue reservar quando abre vaga.
- O texto dos créditos não promete mais uma renovação automática que não existe.
- A virada do mês passa a valer mesmo com a página aberta.
- O Salão mostra a mesa que já começou e usa o personagem ativo.
- Falha de conexão em Contratos e Personagens mostra erro com opção de repetir, e não uma lista vazia.
- Cada página tem seu título na aba. Endereço inexistente ou sem permissão mostra aviso.
- Erro inesperado mostra uma tela em português com "Recarregar".

### Staff
- "Definir créditos" abre com o saldo atual e pede confirmação de/para.
- "Atualizar oferta" abre com o estoque e o desconto atuais.
- Resultado das ações sempre visível, contraste corrigido na Sala dos Mestres e "Gerenciar contrato" leva ao painel.
- Trocar de contrato na Sala dos Mestres não leva mais o relato escrito para o encerramento do outro.
- Contrato futuro explica por que o encerramento está bloqueado, em vez de "Processando…".

### Técnico
- `react-router` 7.9.6 → 7.18.8.
- Migração não aplicada: valor do ouro legível na mensagem de recompensa e dois índices em compras.
