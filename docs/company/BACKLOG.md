# Backlog — Guilda de Thal'Maren

Conferido no `HEAD` 0c721ee (branch `claude/beautiful-galileo-ucxc9d`). Banco de produção, Vercel e painel do Supabase não foram consultados.

Legenda: esforço P/M/G · prioridade P0 (mais urgente) a P3. "Migração" significa arquivo no repositório; aplicar só com o ok do Guilherme.

## 1. Em andamento no ciclo 1

Detalhes no `CHANGELOG.md` (V0.13.1). Publicado só depois do merge do Guilherme.

- Rascunho preservado na renovação do token
- Reserva para quem está na fila
- Texto de renovação de créditos
- Ciclo do mês
- Aviso de mensagens após compra
- Erro x vazio
- Tela de erro
- Salão com mesa iniciada e personagem ativo
- Título por página e aviso de rota
- react-router 7.18.8 (no `HEAD` o lock está em 7.9.6)
- Créditos/oferta com valor atual
- Avisos visíveis, contraste, Gerenciar contrato e "Processando" na staff
- Migração do texto do ouro + índices (**não aplicada**)

## 2. Decisões do Guilherme

### MFA obrigatório para Super ADM · P1
- **Problema:** o segundo fator só é exigido de quem já o cadastrou.
- Valor: protege a conta que cria acessos e troca senhas. · Esforço M · Risco: trancar o Super ADM fora.
- **Recomendação:** exigir. Primeiro todos os Super ADM cadastram, depois liga a exigência.
- **Aceite:** Super ADM sem fator é levado ao cadastro e não usa RPC de administração nem a Edge Function; com fator e `aal2`, usa normalmente.

### Autenticador perdido e segundo Super ADM · P1
- **Problema:** o site só diz "Procure a administração"; a Edge Function não remove fator.
- Valor: recuperar acesso sem improviso. · Esforço P (procedimento) ou M (ação na tela) · Risco: remoção indevida de fator.
- **Recomendação:** manter dois Super ADM reais e escrever o procedimento pelo painel do Supabase antes de ligar o MFA obrigatório. Botão no site fica para depois.
- **Aceite:** procedimento escrito e testado uma vez com conta de teste; dois Super ADM ativos conferidos.

### Presença com 0 PEG · P1
- **Problema:** quem recebe 0 PEG vira "ausente" e o servidor recusa ouro.
- Valor: presença e ouro corretos. · Esforço M (migração e tela) · Risco: mexe no encerramento e nas Crônicas.
- **Recomendação:** separar presença de PEG. Presente pode ter 0 PEG e ouro; ausente recebe zero.
- **Aceite:** presente com 0 PEG e 10 PO fica "presente" com o ouro; ausente com ouro é recusado.

### Sessão que não aconteceu · P1
- **Problema:** depois do horário não dá para cancelar; só encerrar com relatório.
- Valor: devolve o crédito de sessão não jogada. · Esforço M (migração) · Risco: cancelar sessão que foi jogada.
- **Recomendação:** ADM e Super ADM podem cancelar contrato aberto já vencido, com motivo, devolvendo o crédito do mesmo mês. Definir o caso de virada de mês.
- **Aceite:** contrato vencido e aberto é cancelado por ADM, as reservas são canceladas e o crédito volta uma única vez.

### Crédito mensal automático · P1
- **Problema:** o crédito é lançado à mão; no mês novo o jogador comum fica sem crédito até alguém lançar.
- Valor: assinante reserva sem esperar. · Esforço M · Risco: crédito em dobro ou para assinante em atraso.
- **Recomendação:** gerar o crédito do mês a partir do plano ativo na primeira necessidade (leitura e reserva), sem tarefa agendada. Até lá, ter um responsável pelo lançamento no dia 1.
- **Aceite:** assinante `active` no mês novo vê o saldo do plano sem ação da staff; repetir não duplica; `past_due` e `canceled` não recebem.

### Fila de espera quando a faixa muda · P2
- **Problema:** contrato sem reservas pode ter a faixa editada mesmo com gente na fila.
- Valor: fila sem personagem incompatível. · Esforço P (migração) · Risco baixo.
- **Recomendação:** tirar da fila os incompatíveis e avisar. A fase do mural (nível ±1) muda essa regra; decidir junto.
- **Aceite:** ao mudar a faixa, quem não cabe sai da fila e recebe mensagem; os demais ficam.

### Editar identidade mantém ficha aprovada · P2
- **Problema:** nome, antecedente, subclasse, história e notas mudam sem voltar para revisão.
- Valor: "aprovada" reflete a ficha atual. · Esforço P (migração) · Risco: revisões demais.
- **Recomendação:** voltar a "pendente" só se mudar subclasse ou antecedente.
- **Aceite:** mudar subclasse deixa a ficha pendente; mudar só a história mantém aprovada.

### Plano da Vercel e uso comercial · P0 antes de cobrar
- **Problema:** não sabemos se o plano atual permite uso comercial (**não verificado**: a página consultada estava bloqueada).
- Valor: evitar suspensão do site. · Esforço P · Risco: custo mensal.
- **Recomendação:** conferir o plano e os termos no painel antes de receber pagamentos.
- **Aceite:** plano atual e regra de uso comercial anotados com o link oficial.

### Backups e senhas vazadas no Supabase · P1
- **Problema:** plano atual desconhecido. A proteção contra senhas vazadas só existe no Pro ou superior (informação não reconferida aqui).
- Valor: recuperar dados e barrar senha conhecida. · Esforço P · Risco: custo mensal.
- **Recomendação:** conferir o plano; com cobrança de assinantes, usar Pro e ligar a proteção.
- **Aceite:** plano anotado, backup com data conferida e proteção ligada (ou recusa registrada).

### CI no GitHub Actions · P1
- **Problema:** não há `.github/`; o build só roda onde alguém lembra.
- Valor: pull request quebrado aparece antes do merge. · Esforço P · Risco baixo; é serviço novo, precisa de aprovação.
- **Recomendação:** aprovar, rodando só `npm ci` e `npm run build`, sem segredos.
- **Aceite:** pull request com teste quebrado fica vermelho.

### pgTAP · P3
- **Problema:** as verificações SQL são scripts rodados à mão.
- Valor: regras do banco testadas sozinhas. · Esforço M · Risco: extensão nova e banco de teste separado.
- **Recomendação:** adiar até existir banco de teste; não instalar em produção.
- **Aceite:** testes de reserva e cancelamento rodam em banco local e falham se a regra quebrar.

## 3. Próximos ciclos, sem decisão

### Oferta sem desfazer venda simultânea · P1
- **Problema:** `item_offer` grava o estoque enviado pela tela e pode repor item já vendido.
- Valor: estoque certo. · Esforço P (migração) · Risco baixo se `stock` opcional mantiver a chamada atual.
- **Aceite:** alterar só o desconto, sem `stock`, preserva o estoque após uma compra intermediária.

### Créditos sem sobrescrever reserva simultânea · P1
- **Problema:** `credit_set` grava valor absoluto. Se o jogador reservar enquanto o ADM confirma, o gasto se perde.
- Valor: saldo certo. · Esforço P (migração) · Risco baixo se o campo novo for opcional.
- **Aceite:** a tela envia o saldo esperado e o servidor recusa se ele mudou.

### Auditoria de cargo e último Super ADM · P1
- **Problema:** a auditoria não guarda cargo antigo nem novo; a trava atual só impede mudar o próprio cargo, sem garantir um Super ADM em trocas simultâneas.
- Valor: rastrear e não perder a administração. · Esforço M (migração e Edge) · Risco médio.
- **Aceite:** o registro mostra antigo e novo; rebaixar o último Super ADM falha, inclusive em duas chamadas ao mesmo tempo.

### `detectSessionInUrl` (login CSRF) · P1
- **Problema:** com fluxo `implicit`, um link pode abrir sessão da conta de outra pessoa.
- Valor: ninguém usa o site na conta errada sem perceber. · Esforço P · Risco: quebrar links do painel. **Confirmar antes se são usados.**
- **Aceite:** abrir URL com tokens no fragmento não cria sessão; login e persistência continuam.

### Login vencido durante queda longa de conexão · P2
- **Problema:** se a internet cair por mais tempo que a validade do login, a verificação pode usar o login vencido, fechar a tela e perder o rascunho.
- Valor: rascunho a salvo também nesse caso. · Esforço P · Risco médio (autenticação).
- **Aceite:** ao voltar a conexão com login vencido, o portal renova antes de verificar e mantém a tela.

### Suspenso altera o próprio nome · P2
- **Problema:** a política de atualização de `profiles` não checa suspensão.
- Valor: suspensão vale para tudo. · Esforço P (migração) · Risco baixo.
- **Aceite:** conta suspensa não altera `display_name`; conta ativa altera.

### Tabela de acessos no celular · P2
- **Problema:** em 360 e 390 px a tabela tem 530 px e os botões "Senha" e "Cargo" ficam fora da área visível; ao rolar, o nome do membro some.
- Valor: administrar pelo telefone. · Esforço M · Risco baixo.
- **Aceite:** em 360 e 390 px, sem rolagem horizontal, com todas as ações alcançáveis.

### Alvos de toque abaixo de 44 px · P2
- **Problema:** estrela da ficha com 29x29 e chips com 42,4 (medido no navegador).
- Valor: toque certeiro. · Esforço P · Risco: mudar layout.
- **Aceite:** estrela e chips medem pelo menos 44x44 px em 390 px.

### Títulos `h1` inconsistentes · P3
- **Problema:** parte das telas usa `PageHeader`, parte usa `h1` próprio.
- Valor: telas coerentes. · Esforço P · Risco baixo.
- **Aceite:** cada rota tem um único `h1` com o mesmo estilo, salvo exceção anotada.

### Mock diferente do servidor · P2
- **Problema:** o `cancel` do mock não exige 48h (pode haver outras diferenças).
- Valor: modo de teste confiável. · Esforço M · Risco baixo.
- **Aceite:** teste cancela a menos de 48h no mock e recebe o mesmo erro do servidor.

### Divisão do JS por rota · P3
- **Problema:** um pacote grande (639 → 530 kB medido em experimento; não refeito aqui).
- Valor: abre mais rápido. · Esforço M · Risco: mudar a cascata do CSS e falhar ao baixar trecho antigo após publicação.
- **Aceite:** `legacy-admin.css` e `vtt.css` importados no `Layout`, capturas iguais, chunk ausente mostra opção de recarregar, checklist do VTT passa.

### Imagens no celular · P3
- **Problema:** peso e uso das imagens para celular não auditados (`guild-hall-mobile.webp` não aparece em `src/`).
- Valor: menos dados no telefone. · Esforço P · Risco: apagar arquivo ainda usado.
- **Aceite:** lista de imagens com peso e uso; cada tela em 390 px baixa só a versão que mostra.

### Versão do `package.json` x rodapé · P3
- **Problema:** `package.json` diz 0.11.0 e o rodapé V0.13.1.
- Valor: saber o que está publicado. · Esforço P · Risco baixo.
- **Aceite:** os dois mostram a mesma versão, com teste que compara.

## 4. Fases já decididas

Uma rodada por vez, nesta ordem.

### 1. Mural · P1
- **Problema:** a reserva ainda usa faixa fixa e não exige ficha pronta.
- Valor: mais contratos abertos a cada personagem. · Esforço G · Risco alto (regra de reserva e fila). Penalidades precisam ser definidas.
- **Aceite:** aceita de nível −1 a +1; exige ficha pronta (não precisa aprovada); faixa vira rótulo; mural com cara de saga.

### 2. Economia · P2
- **Problema:** não há extrato de ouro e PEG, promoções nem devolução de compra.
- Valor: saldo explicável. · Esforço G · Risco alto (dinheiro do jogo).
- **Aceite:** cada mudança de saldo gera um lançamento; a soma bate com o saldo; devolução não repete.
- **Referência:** [pgledger](https://github.com/pgr0ss/pgledger) (MIT): só o padrão de tabela de lançamentos, sem dependência.

### 3. Personagem · P2
- **Problema:** não há assistente de criação nem de evolução.
- Valor: ficha certa sem conhecer as regras. · Esforço G · Risco: licença do conteúdo (só SRD 5.1).
- **Aceite:** criar e evoluir só com opções do SRD 5.1, com atribuição visível.
- **Referências:** [5e-srd-api](https://github.com/5e-bits/5e-srd-api): código MIT (conferido); conteúdo OGL 1.0a, segundo o README de `packages/5e-database`, em inglês. [rpg-world](https://github.com/rebecamorais/rpg-world): GPLv3 (conferido), só referência, sem copiar código.

### 4. Mensagens · P3
- **Problema:** não há canal do contrato nem chamado de suporte.
- Valor: combinar a mesa e pedir ajuda no site. · Esforço G · Risco: privacidade e moderação.
- **Aceite:** só participantes e o mestre leem o canal; só o autor e a staff leem o chamado.
