# Decisões técnicas

## 28/12/2026 — Mochila: equipado, consumível e descarte (ciclo 20)

O Guilherme pediu uso infinito para armadura e espada, só consumível com um uso, separar usados de equipados (com bônus) e poder tirar itens comprados. Aprovou entregar ligado (`gear`).

- **Regras no item, não na tela:** `consumable`, `rarity`, `magic`, `attunement` e `effects` (formato v1, validado no servidor). A categoria só dá o começo; a administração ajusta.
- **Uma armadura e um escudo equipados; armas sem limite; até 3 sintonias.** O personagem travado protege os limites contra dois cliques ao mesmo tempo.
- **Descartar não devolve ouro** e não mexe na compra. Sai primeiro uma unidade guardada.
- **Desligar `gear` devolve o "Usar" de antes**, para nada ficar preso na mochila.
- **Uma conta só, em dois lugares:** `private.guild_stats_compute` e `src/lib/stats.ts`, conferidas pelos mesmos vetores. Por enquanto todo ataque conta proficiência; as listas por classe vêm no ciclo 22.
- **Sem recopiar funções grandes:** `public.guild_player` passa por um porteiro que confere o texto atual antes de entrar, como no ciclo 18.

## 28/12/2026 — Ciclo 19: ouro do mestre, Biblioteca e Mural

- **Recompensa no encerramento:** preencher PEG ou ouro de quem não foi marcado marca Presente. De quem está Ausente, o valor fica guardado e a tela avisa; ausente continua sem receber nada.
- **Lançamento manual:** aprovado pelo Guilherme, sem interruptor. Só ADM e Super ADM; o mestre não lança. Motivo de 3 a 500 caracteres, nunca negativo, o nível não desce e ninguém lança no próprio personagem. A linha `ledger_adjust` em `guild_features` só avisa a tela que a migração chegou.
- **Biblioteca só do Super ADM** por gatilho na tabela, como no ciclo 17, em vez de recopiar `guild_action` e `guild_edit`. Vale para qualquer caminho com conta.
- **Autor no Mural:** todo membro passa a ler o nome de quem contou cada boato, já que os boatos são públicos para os membros.

## 28/12/2026 — Música da taverna (ciclo 24)

- **Música gerada no navegador, sem arquivo e sem licença; faixas enviadas pelo Guilherme podem entrar depois em `public/assets/audio`.** A Web Audio API compõe tudo na hora (`src/lib/tavernAudio.ts`): nada de rede, e a política de segurança do site não muda.
- **Nunca começa sozinha.** Respeita o bloqueio de som automático dos navegadores e quem está num lugar silencioso. Volume e camadas ficam no `localStorage`.
- **Um só controle por aba,** fora das telas, para a música seguir entre as rotas. Ao sair da conta, ela para.
- **Na mesa, 35% do volume escolhido,** decidido pela rota no `Layout`, sem tocar nos arquivos da mesa. O botão aparece no canto da mesa só depois que a música começa.
- **Agenda pelo relógio do áudio:** um único timer de 100 ms agenda as notas 0,3 s à frente (1,5 s com a aba em segundo plano). Pausado, o timer para e o áudio é suspenso.
- **Painel próprio em vez do `Sheet`:** o `Sheet` é pensado para a coluna de detalhes das telas. No celular, o painel vira uma folha presa ao pé da tela.

## 26/12/2026 — Mesa virtual: arrastar e marcar

O Guilherme pediu que o jogador arraste o personagem em vez de tocar no destino, que consiga marcar no mapa, e que a mesa siga o que os VTTs profissionais fazem, do nosso jeito. A regra de não mudar o VTT fica suspensa só para isso.

- **Tocar na casa não move mais.** Quem não consegue arrastar usa as setas, no teclado ou na tela.
- **O deslocamento avisa e não bloqueia,** porque corrida, magia e terreno são do mestre.
- **Uma marcação por pessoa, por 5 minutos.** A mesa é lida a cada 1 ou 2 segundos: um sinal que sumisse rápido, como nos VTTs com tempo real, poderia nem aparecer.
- **O banco só recebe o destino,** ao soltar. Os outros veem o boneco chegar, e não o trajeto.
- As páginas oficiais dos VTTs não abriram na rede do ambiente; a pesquisa usou resumos de busca.

## 26/12/2026 — Cinco regras da parte do mestre

O Guilherme aprovou as cinco recomendações:
1. O mestre remarca um contrato com reservas, com motivo e aviso. Quem já estava inscrito pode cancelar sem perder o crédito.
2. Só ADM e Super ADM corrigem recompensa errada, com motivo registrado.
3. O mestre não pode ter duas mesas no mesmo horário.
4. O ADM cria conta de jogador, sem mudar cargos.
5. O ADM muda nome e preço de item, sem alterar compras já feitas.

A coordenação acrescentou que a nova data fica a pelo menos 24 horas, para o jogador ter tempo de decidir. Ele foi avisado e pode pedir outro prazo.

## 26/12/2026 — Banco: aplicar direto e relatar

Depois de ler e aprovar a mudança das compras, o Guilherme decidiu: "eu quero que passe direto e você só me dê um relatório quando finalizado". O que está planejado é aplicado sem leitura prévia, com relatório no fim. Continuam dependendo dele: exclusão de dados, custo ou serviço novo e o que está em debate.

## 25/12/2026 — Publicar sem pedir autorização a cada entrega

Registrado pela coordenação. O Guilherme decidiu: o que está planejado é publicado sem pedir autorização a cada entrega, e já ligado. Nas palavras dele: "A única coisa que você me avisa quando precisa de uma permissão". Motivo informado: o trabalho seguir sem ele.

- Continua desligada a desistência depois do prazo sem devolver o crédito, em debate.
- Pedido recusado na tela não se insiste.
- Continuam dependendo dele: custo novo, exclusão de dados, regulamento sem texto final, punição por faltas e limite de fichas.
- **Falta:** ele confirmar a nova redação das regras 1 e 2 do `CLAUDE.md`, que ainda têm o texto antigo.

## 25/12/2026 — Denúncia na conversa do contrato

O Guilherme aprovou a regra da denúncia e mandou ligar. `chat_complaints` e `contract_chat` foram ligados juntos, para a conversa não abrir sem denúncia, em 25/12/2026, às 18h59 UTC, com a V0.22.0 no ar.

## 25/12/2026 — Mensagens e promoções

O Guilherme deu três oks separados: publicar a V0.20.0 (PR #19), aplicar a migração das mensagens (`20261225152206`) e a das promoções (`20261225152412`). Depois mandou ligar as promoções e o suporte. A conversa do contrato espera a regra de denúncia.

## 25/12/2026 — Sete funções do jogador ligadas

O Guilherme aprovou ligar todas as funções prontas, menos a desistência depois do prazo. Foram ligadas sete. O regulamento com aceite também foi aprovado, mas espera os textos completos, como já estava decidido: ligado sem texto, não pede aceite de nada.

## 25/12/2026 — Mural, economia, personagem e funções desligadas no banco

O Guilherme deu ok, separadamente, para aplicar as migrações do mural (`20261225002948`), da economia (`20261225124603`), do personagem (`20261225131122`) e das funções desligadas (`20261225134935`). Aplicar não liga nada: ligar cada uma é outra decisão. Cada ok vale só para aquela migração.

## 25/12/2026 — Exceção no VTT para o movimento no mapa

O Guilherme pediu para resolver a demora do boneco no mapa da mesa virtual. A regra de não mudar o VTT ficou suspensa só para isso. A exceção terminou com a V0.17.1: a regra 3 volta a valer inteira. A saída adotada é mover na hora do clique e reler a mesa com mais frequência. O tempo real do Supabase, serviço novo, depende dele.

## 25/12/2026 — Publicação sem perguntar, por duas horas

O Guilherme autorizou publicar no site, sem perguntar, o que passar no teste independente, e renovou por mais duas horas a partir de cerca de 12:44 UTC (até cerca de 14:44 UTC). A primeira janela, iniciada por volta de 00:15 UTC, acabou. O banco fica de fora.

## 25/12/2026 — Melhorias do jogador

O Guilherme aprovou construir as oito propostas e pediu para não publicar nada delas ainda: ficam salvas para ligar depois. Mudou duas:
- **Prazo de cancelamento:** 24 horas no lugar de 48.
- **Personagens:** duas fichas ativas e aposentadoria ficaram em espera. Ele vai debater com o pessoal, então nada disso é construído por enquanto.

A devolução de compra está na lista, então sai desligada junto com o extrato da economia, que fica ligado.

## 25/12/2026 — Regulamento e privacidade

- Responsável no texto: **Mestres da Lorota**, com o nome do Guilherme por enquanto.
- Os demais dados e decisões (documento, contato, pagamento, prazos) ficam em espera, porque o portal ainda não vai ao ar de verdade. A tela de aceite é construída e fica desligada; só liga com o texto completo.

## 25/12/2026 — Repositório público por enquanto

O Guilherme só quer deixar o repositório privado se isso não exigir pagamento. No plano gratuito da Vercel, publicar de repositório privado é limitado aos commits do dono da conta. Fica público até a contratação do plano pago. Enquanto isso, não escrever aqui detalhes de falhas de segurança em aberto.

## 24/12/2026 — Faltas

- **Bloqueio por 3 faltas no mês: desligado.** O Guilherme definiu a regra e, no mesmo dia, pediu para deixá-la de lado enquanto discute com um interessado no projeto. O código do servidor existe atrás de um interruptor (`private.guild_absence_limit()`, nulo = desligado) e a tela não a menciona.
- Se for ligada: vale a data da sessão, no horário de São Paulo; reservas já feitas continuam; não vale para a staff; faltas anteriores não contam; o regulamento precisa ser aceito antes.
- **Correção de falta por engano: aprovada,** só para ADM e Super ADM.
- **Prioridade:** terminar a parte do jogador antes de discutir a do mestre.

## 24/12/2026 — Ciclo 4 (regras aprovadas pelo Guilherme)

- **Crédito gerado na leitura e na reserva,** sem tarefa agendada. Um lançamento por mês, nunca alterado: troca de plano vale no mês seguinte. Ativo com vencimento passado não gera, porque nada marca o atraso sozinho.
- **Virada de mês:** mantida a regra atual. Sessão de 31/12 cancelada em 01/01 não devolve o crédito.
- **Presença separada do PEG.** Sem a migração, a tela recusa presente com 0 PEG antes de gravar, porque o banco antigo registraria falta.
- **MFA em migração própria,** que se recusa a entrar se nenhum Super ADM ativo tiver autenticador. O comando de emergência está no topo do arquivo.

## 24/12/2026 — Ciclo 3

- **Vencimento do login na hora do aparelho.** O SDK compara a hora do servidor com a do aparelho. `src/lib/sessionClock.ts` converte o prazo na chegada, só para decidir quando renovar; quem aceita o login continua sendo o servidor. Ao atualizar o SDK, reconferir as folgas de 90 e 120 s.
- **Trava do último Super ADM na tabela.** Vale para a função atual, a nova e mudanças manuais. Não impede excluir nem suspender, para não travar manutenção.

## 24/12/2026 — Ciclo 2

- **Conferência opcional de valores.** A tela envia o saldo ou estoque que mostrou, e o servidor recusa se mudou. Sem esses campos, nada muda; por isso front e migração podem entrar em qualquer ordem.
- **Login vencido é renovado antes da verificação.** Renovação recusada fecha a tela; falha de rede mantém e tenta de novo. Um login que já chega vencido indica relógio errado e não é renovado, para evitar laço.

## 24/12/2026 — Ciclo 1

- **Renovação do login em segundo plano.** Com o mesmo usuário já validado, a tela fica aberta. Falha de rede tenta de novo a cada 30 s; recusa, troca de conta, saída ou MFA pendente fecham. Antes, a renovação apagava rascunhos.
- **Quem está na fila reserva pelo fluxo normal quando há vaga.** O servidor já aceitava. A fila continua sem prioridade: quem reservar primeiro fica com a vaga.
- **Mesa iniciada aparece no Salão por até 12 horas.** Depois disso a próxima mesa futura tem prioridade, para um contrato esquecido aberto não escondê-la.
- **`react-router` 7.18.8, só no lockfile.** Zera o `npm audit` dentro da faixa já aceita. O risco prático era baixo, porque o portal não usa renderização no servidor.
- **Divisão do JS por rota adiada.** Reduz o carregamento inicial de 639 para 530 kB, mas muda a ordem do CSS se não for feita com cuidado, inclusive na mesa.
- **Sem cache permanente em `/assets/`.** As imagens de `public/assets` não têm hash no nome e ficariam desatualizadas no navegador.
- **Um arquivo de estado em vez de quatro.** `STATUS.md` cobre estado, continuidade e riscos; o roteiro das fases fica no `CLAUDE.md` e no `BACKLOG.md`.
