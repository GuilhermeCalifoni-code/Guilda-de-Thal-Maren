# Backlog — Guilda de Thal'Maren

Atualizado em 25/12/2026. Plano da Vercel e painel do Supabase não foram conferidos.

Legenda: esforço P/M/G · prioridade P0 (mais urgente) a P3. "Migração" significa arquivo no repositório; aplicar conforme a autorização em vigor (`STATUS.md`).

## 0. Agora

- Manter pelo menos dois ADMs ativos para atender denúncia.
- Aplicar `20270103120000_guild_ciclo14_compras`: a confirmação na tela expirou e espera o Guilherme.

### Mestre: fila, sem decisão
- Ver os inscritos com a ficha antes da sessão.
- Histórico da administração com ação, autor e alvo.
- Separar o `MasterScreen` e trocar o CSS antigo, por tela.

### Mestre: perguntas abertas para o Guilherme
- Como remarcar um contrato que já tem reservas?
- Quem corrige uma recompensa errada?
- O mestre pode ter duas mesas no mesmo horário?
- O ADM pode criar conta de jogador?
- O ADM pode mudar preço e nome de item?

### Pendências conhecidas
- Hora errada no aparelho esconde contratos.
- Personagens, fila e mochila limitados a 1.000 linhas.
- Telas ainda "quadradas": Boatos, Crônicas, Biblioteca, editor da ficha e "Sua próxima mesa" no Salão.
- Ficha entre 961 e 1024 px: com Constituição treinada, o losango fica sozinho numa linha.
- Salão em 961 px: o texto de Biblioteca sai da tela, e o do Mercado também, com bolsa muito grande.
- Alvos abaixo de 44 px: seletor de personagem (43) e "Salvar e enviar" do editor em 768 px (42).

## 1. Entregue, falta concluir

- Regulamento com aceite: completar os textos, publicar e só então ligar `terms`. Desistência tardia segue desligada, por decisão do Guilherme.
- Provar no site real: mesa com duas pessoas, criação de personagem e o `.ics` num aplicativo de agenda.
- Registrar o plano de cada jogador na Administração.
- Super ADMs cadastram o autenticador; depois, aplicar `20261225120000` (MFA obrigatório).

## 2. Decisões do Guilherme

### Autenticador perdido e segundo Super ADM · P1
- **Problema:** o site só diz "Procure a administração"; a Edge Function não remove fator.
- Valor: recuperar acesso sem improviso. · Esforço P (procedimento) ou M (ação na tela) · Risco: remoção indevida de fator.
- **Recomendação:** manter dois Super ADM reais e escrever o procedimento pelo painel do Supabase antes de ligar o MFA obrigatório. Botão no site fica para depois.
- **Aceite:** procedimento escrito e testado uma vez com conta de teste; dois Super ADM ativos conferidos.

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

### QR some se o login renovar durante o cadastro obrigatório · P3
- **Problema:** a tela recomeça e o código já escaneado deixa de valer. Não tranca ninguém: basta recomeçar.
- Valor: cadastro sem susto. · Esforço P · Risco médio (validação de acesso).
- **Aceite:** renovar o login com o QR aberto mantém o mesmo QR, sem abrir o portal.

### Primeira troca de senha falha com login recém-vencido · P3
- **Problema:** se o login venceu só na hora do servidor, trocar a senha falha na primeira tentativa e funciona na segunda. MFA deve se comportar igual (hipótese).
- Valor: menos erro sem explicação. · Esforço P · Risco baixo.
- **Aceite:** a primeira tentativa funciona, sem repetir a troca.

### Desconto alterado por dois ADMs ao mesmo tempo · P3
- **Problema:** a oferta confere só o estoque; o último desconto salvo prevalece sem aviso.
- Valor: preço certo. · Esforço P (migração) · Risco baixo.
- **Aceite:** a tela envia o desconto esperado e o servidor recusa se ele mudou.

### Mock sem mensagens automáticas · P3
- **Problema:** o modo de teste não cria os avisos de reserva, vaga, recompensa e compra, nem simula conta suspensa.
- Valor: testar Mensagens de ponta a ponta. · Esforço M · Risco baixo.
- **Aceite:** reservar no modo de teste gera o mesmo aviso do servidor.

### Divisão do JS por rota · P3
- **Problema:** um pacote grande (639 → 530 kB medido em experimento; não refeito aqui).
- Valor: abre mais rápido. · Esforço M · Risco: mudar a cascata do CSS e falhar ao baixar trecho antigo após publicação.
- **Aceite:** `legacy-admin.css` e `vtt.css` importados no `Layout`, capturas iguais, chunk ausente mostra opção de recarregar, checklist do VTT passa.

### Imagens no celular · P3
- **Problema:** peso e uso das imagens para celular não auditados (`guild-hall-mobile.webp` não aparece em `src/`).
- Valor: menos dados no telefone. · Esforço P · Risco: apagar arquivo ainda usado.
- **Aceite:** lista de imagens com peso e uso; cada tela em 390 px baixa só a versão que mostra.

### Ajustes pequenos do personagem e das melhorias · P3
- **Evolução em dois aparelhos:** quem sobe de nível num aparelho e abre em outro antes de registrar não vê o que falta atualizar.
- **Seletor de personagem na ficha:** cerca de 43 px de altura no celular; o mínimo é 44.
- **Regulamento:** o rascunho fala em 48 horas, sem cancelamento depois. O prazo no ar já é de 24 horas: mudar o rascunho antes de publicar.
- **Bárbaro nível 20:** o portal não aplica o +4 em Força e Constituição.
- **Aviso repetido na evolução:** quando se perdem a resposta e a releitura, aparece "tente de novo" com a ficha já certa.
- **PV em duas abas:** PV somados à mão em outra aba e confirmados no assistente somam de novo.
- **Informações da sessão (`SessionInfoEditor`):** quem digita enquanto salva vê o aviso de mudança feita por outra pessoa.
- **Publicar termos (`TermsPublish`):** a confirmação fala em aceite obrigatório mesmo com `terms` desligado.
- **Movimento na mesa:** um movimento sem resposta por mais de 15 s pode ser aplicado depois de um mais novo.

### Tempo real na mesa · depende do Guilherme
- **Problema:** a releitura a cada 1 a 2 s gasta mais tráfego (estimativa em `STATUS.md`).
- **Opção:** tempo real do Supabase. É serviço novo e precisa de aprovação.

## 4. Fases já decididas

Mural, economia, personagem e jornada do jogador estão no ar, com a punição por faltas desligada.

### 2. Economia · P2
- **Situação:** extrato de ouro e PEG e compras recentes no ar (V0.16.0); devolução de compra ligada em 25/12/2026.
- **Promoções:** ligadas em 25/12/2026 (V0.20.0). Limite conhecido: enquanto a consulta das funções falha, o item aparece com o preço cheio e a compra é recusada, sem cobrança errada.

### 4. Mensagens · P3
- **Situação:** suporte ligado em 25/12/2026. Conversa do contrato com denúncia no ar e ligada (V0.22.0).
- **Ainda a decidir, se não estiver coberto pela regra aprovada:** tempo de guarda do texto apagado e leitura da conversa quando o contrato é cancelado (hoje, só o mestre).
- **Aceite:** só participantes e o mestre leem o canal; só o autor e a staff leem o chamado.

## Jogador 100% redondo (levantado em 25/12/2026)

Feito por leitura do código, a pedido do Guilherme. O que ia ligado foi entregue nas versões V0.17.0 e V0.18.0.

**Ligado em 25/12/2026:** sete das nove funções. Faltam a desistência tardia e o regulamento com aceite (ver `CLAUDE.md`, "Regras do jogo").

**Com a chefia:** saída da Guilda e dados pessoais.

**Preparar para a parte do mestre:** situação do personagem (ativo, aposentado, morto), tabela própria para informações privadas da sessão, movimentos de item com origem, e regra para remarcar sessão com reservas.

**Pronto quando:** conta nova chega à primeira reserva sem ajuda; toda mudança em crédito, vaga, ouro, PEG ou ficha gera mensagem com motivo; o jogador sabe custo e prazo antes de confirmar, e hora, acesso e o que levar antes da sessão; vê presença, recompensa, crônica e extrato depois; e um jogador real percorreu tudo no site no ar.
