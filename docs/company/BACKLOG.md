# Backlog — Guilda de Thal'Maren

Atualizado em 25/12/2026. Plano da Vercel e painel do Supabase não foram conferidos.

Legenda: esforço P/M/G · prioridade P0 (mais urgente) a P3. "Migração" significa arquivo no repositório; aplicar só com o ok do Guilherme.

## 1. Entregue, falta concluir

- Rodada 4 e ciclos 1 a 7 estão em produção (V0.17.0), com banco e Edge Function.
- Movimento no mapa da mesa (V0.17.1) e jornada do jogador (V0.18.0): em teste independente, sem publicar. Estado em `STATUS.md`.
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

### `detectSessionInUrl` (login CSRF) · P1
- **Problema:** com fluxo `implicit`, um link pode abrir sessão da conta de outra pessoa.
- Valor: ninguém usa o site na conta errada sem perceber. · Esforço P · Risco: quebrar links do painel. **Confirmar antes se são usados.**
- **Aceite:** abrir URL com tokens no fragmento não cria sessão; login e persistência continuam.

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
- **Regulamento:** o rascunho fala em 48 horas, sem cancelamento depois. Precisa mudar antes de ligar as 24 horas ou a desistência.
- **Bárbaro nível 20:** o portal não aplica o +4 em Força e Constituição.
- **Aviso repetido na evolução:** quando se perdem a resposta e a releitura, aparece "tente de novo" com a ficha já certa.
- **PV em duas abas:** PV somados à mão em outra aba e confirmados no assistente somam de novo.

### Tempo real na mesa · depende do Guilherme
- **Problema:** a releitura a cada 1 a 2 s gasta mais tráfego (estimativa em `STATUS.md`).
- **Opção:** tempo real do Supabase. É serviço novo e precisa de aprovação.

## 4. Fases já decididas

O mural (V0.15.0), a economia (V0.16.0) e o personagem (V0.17.0) estão no ar, com a punição por faltas desligada.

### 2. Economia · P2
- **Situação:** extrato de ouro e PEG e compras recentes no ar (V0.16.0); devolução de compra desligada.
- **Falta:** promoções.

### 3. Personagem · P2
- **Situação:** assistente de criação e evolução com SRD 5.1 no ar (V0.17.0).
- **Referências:** [5e-srd-api](https://github.com/5e-bits/5e-srd-api): código MIT (conferido); conteúdo OGL 1.0a, segundo o README de `packages/5e-database`, em inglês. [rpg-world](https://github.com/rebecamorais/rpg-world): GPLv3 (conferido), só referência, sem copiar código.

### 4. Mensagens · P3
- **Problema:** não há canal do contrato nem chamado de suporte.
- Valor: combinar a mesa e pedir ajuda no site. · Esforço G · Risco: privacidade e moderação.
- **Aceite:** só participantes e o mestre leem o canal; só o autor e a staff leem o chamado.

## Jogador 100% redondo (levantado em 25/12/2026)

Feito por leitura do código, a pedido do Guilherme.

**No ar desde a V0.17.0:**
- Aviso ao jogador quando recebe falta, sem citar bloqueio, com o caminho para pedir correção.
- Comentário na revisão da ficha, visível na ficha e na mensagem.

**Pronto na V0.18.0, em teste (vai ligado):**
- Textos da reserva: data-limite das 48 h, perda do crédito por falta e renovação automática do crédito.
- Reler mensagens e contratos ao voltar para a aba.
- Página "Como funciona" e passos do primeiro acesso.
- "Já joguei" no mural e link nos avisos.
- Adicionar à agenda, com "horário de Brasília".

**Decidido em 25/12/2026: construir e deixar desligado** até o Guilherme mandar ligar. A lista e as regras estão no `CLAUDE.md`, em "Regras do jogo". Entram na mesma leva o regulamento e a política de privacidade com aceite. Telas e servidor estão prontos na V0.18.0, em teste (migração `20261229120000` não aplicada); a devolução de compra já está no banco, desligada.

**Com a chefia:** saída da Guilda e dados pessoais.

**Preparar para a parte do mestre:** situação do personagem (ativo, aposentado, morto), tabela própria para informações privadas da sessão, movimentos de item com origem, e regra para remarcar sessão com reservas.

**Pronto quando:** conta nova chega à primeira reserva sem ajuda; toda mudança em crédito, vaga, ouro, PEG ou ficha gera mensagem com motivo; o jogador sabe custo e prazo antes de confirmar, e hora, acesso e o que levar antes da sessão; vê presença, recompensa, crônica e extrato depois; e um jogador real percorreu tudo no site no ar.
