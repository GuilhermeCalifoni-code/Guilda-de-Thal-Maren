# Guilda de Thal'Maren — guia do projeto para o Claude Code

Portal privado de uma guilda de RPG persistente de D&D 5e (regras de 2014). O jogador assina um plano, cria personagens, reserva contratos (sessões únicas, as "oneshots") com um mestre e joga numa mesa virtual (VTT) dentro do próprio site.

O dono do projeto é o Guilherme. As sessões do Claude Code planejam, implementam, testam e entregam em ciclos, com a equipe de agentes descrita em "Como trabalhamos".

**Comece por aqui:** depois deste arquivo, leia `docs/company/STATUS.md` (onde paramos), `BACKLOG.md` (o que vem) e `DECISIONS.md` (por que está assim), na mesma pasta.

## Links

| O quê | Onde |
|---|---|
| Repositório | https://github.com/GuilhermeCalifoni-code/Guilda-de-Thal-Maren |
| Site em produção | https://guilda-thalmaren.vercel.app |
| Banco (Supabase) | https://supabase.com/dashboard/project/wyhpimjeymnabszkmdrx |
| Projeto na Vercel | `guilda-thalmaren`, conectado ao GitHub: a `main` publica em produção e cada pull request ganha um preview |

## Regras que nunca mudam

1. **Merge só com o ok do Guilherme,** dado para aquele pull request. A autorização de um não vale para o próximo.
2. **Nunca aplique nada no banco de produção.** Mudança no banco vai numa migração no repositório. Aplicar migração ou publicar a Edge Function só com o ok do Guilherme para aquela entrega. Se ele recusar o pedido na tela, não insista: pergunte.
3. **O VTT não muda,** a não ser que o Guilherme peça. (Em 26/12/2026 ele pediu arrastar e marcar; feito isso, a regra volta a valer.) Isso cobre `src/vtt.css`, `src/features/vtt/*`, `src/vtt-utils.mjs` e a rota `/mesa/:missionId`. No fim de toda rodada, rode o checklist de regressão do VTT (está nos relatórios em `docs/`).
4. **`src/features/usePortalFeature.tsx` não passa de 237 linhas.** Um teste de congelamento confere isso. Lógica nova vai para a própria tela, para `src/lib` ou para `src/components/ui`.
5. **Sem dependência nova** e sem serviço novo (Storage, Realtime, tarefas agendadas, Edge Functions), a menos que o prompt diga que foi aprovado.
6. **Os ciclos seguem sem pausa.** O Guilherme dispensou a parada entre rodadas em 24/12/2026. Merge e banco de produção continuam pedindo o ok dele.
7. **Nada de segredo no repositório.** As variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` ficam na Vercel.

## Como trabalhamos

- **Ciclo:** auditar, priorizar, implementar, testar, revisar de forma independente, documentar e abrir o pull request.
- **Equipe:** onze perfis de agente em `.claude/agents/`. Use quantos o trabalho pedir e crie outros se faltar função. Evite dois agentes editando os mesmos arquivos.
- **Ordem comum:** `backend-database-engineer` (servidor e modo de teste), `ui-ux-designer` (desenho), `frontend-engineer` (telas) e `qa-code-reviewer` (teste em uma cópia, antes do pull request). Entrega reprovada volta para correção e é testada de novo.
- **Conversa com o Guilherme:** em português simples, sem jargão, dizendo o que muda para quem usa e o que depende dele.
- **Prioridade atual:** terminar primeiro tudo o que é do **jogador**. As melhorias e regras da parte do mestre serão discutidas com ele depois.

## Stack

- React 19, TypeScript, Vite, react-router e @tanstack/react-query.
- Supabase: Auth, Postgres 17 com segurança por linha e funções no servidor.
- Vercel.
- Fontes locais via @fontsource, porque a política de segurança do site bloqueia CDNs: Cinzel (títulos), Alegreya Sans (interface) e Alegreya (só para leitura longa).

## Comandos

| Comando | Para quê |
|---|---|
| `npm run dev` | Servidor local. Com `VITE_MOCK=1`, usa dados de teste em vez do banco. |
| `npm test` | Testes (`node --test tests/*.test.mjs`). |
| `npm run build` | Testes, `tsc --noEmit` e build. Tem de passar antes de qualquer pull request. |
| `npm run shots` | Capturas de tela das rotas. |

**Modo de teste:** rode `VITE_MOCK=1 npm run dev` e abra a rota com `?mock=<cenário>`. Cenários existentes: `login`, `player`, `gm`, `admin`, `super_admin`, `r2*`, `r3*`, `r4`, `r4_gm`, `r4_gm_no_credits`, `r4_gm_past_due`, `r4_gm_reward`, `r4_past_due`, `r4_canceled`, `r4_missing_subscription`, `r4_notices` e, do ciclo 19, `c19_admin`, `c19_super_admin` e `c19_no_migration`. Toda tela nova precisa funcionar no modo de teste, e regra nova do servidor precisa ser espelhada em `src/dev/mockSupabase.ts`.

## Estrutura

- `src/app/`: rotas (`routes.tsx`), layout, papéis (`roles.ts`) e o cabeçalho (`shell/`).
- `src/features/<tela>/`: uma pasta por tela.
  - Do jogador: `home` (Salão), `missions` (Contratos), `characters`, `market`, `library`, `rumors`, `archive` (Crônicas), `notifications` (Mensagens) e `profile`.
  - Da staff: `master`, `admin` e `accounts`.
  - E a mesa: `vtt` (o mapa fica em `VttMap.tsx`, com o estilo em `src/styles/lanterna/table.css`).
- `src/components/ui/`: peças comuns (PageHeader, FilterChips, SideNav, EmptyState, Skeleton, Toast, Sheet, ActiveCharacter).
- `src/lib/`: regras do front, como `contractAction.ts` (estado do botão de cada contrato), `format.ts` (`plural()`, datas curtas, `relativeTime()`) e `activeCharacter.ts`.
- `src/styles/lanterna/`: a linguagem visual atual (`tokens.css` e `ui.css`).
- `src/styles/legacy-admin.css` e os `.css` antigos na raiz de `src/`: só as telas de staff ainda usam. Não acrescente nada neles.
- `supabase/migrations/`: migrações versionadas. `supabase/tests/`: scripts SQL de verificação.
- `docs/redesign-rodada-N.md`: relatório de cada rodada.
- `scripts/`: verificações por rodada, capturas e o relatório de uso de CSS.

## Linguagem visual: Lanterna

- **Só tokens.** Use as variáveis de `src/styles/lanterna/tokens.css` (`--ln-bg`, `--ln-surface`, `--ln-brass`, `--ln-text`, `--ln-muted`, `--ln-ok`, `--ln-warn`, `--ln-danger`, `--ln-alert`, `--ln-mode-master` etc.). Nada de hex solto em tela. Se faltar uma cor, crie um token com nome semântico.
- **Acessibilidade:**
  - contraste mínimo de 4,5:1, inclusive em texto apagado;
  - alvos de toque de 44 px;
  - foco visível em `--ln-brass-hi`;
  - tudo utilizável só pelo teclado.
- **Movimento:** só para dar continuidade, com os tokens `--ln-dur-*`. Com `prefers-reduced-motion: reduce`, nada se desloca.
- **Textos:**
  - plural sempre com `plural()`, nunca "1 itens";
  - datas no formato curto ("Sex, 25 dez · 18h");
  - textos em português do Brasil, no tom da Guilda.
- **Sem rolagem horizontal** em 360 e 390 px.
- O Guilherme acha as telas "quadradas demais". Prefira separar seções com linha e ornamento em vez de caixas, e a sensação de saga a cara de painel de sistema.

## Banco: como funciona

- **Ninguém grava direto nas tabelas.** Toda mudança passa por funções em `private.*` com `security definer` e `set search_path to ''`. O front chama a versão pública em `public.*`, que é uma função SQL que só repassa para a privada: `guild_action`, `guild_edit`, `guild_extra`, `guild_vtt`, `guild_manage`, `guild_member_list` e `guild_master_names`.
- **Em toda função nova:** `revoke all ... from public, anon, authenticated` e `grant execute ... to authenticated`.
- **Leitura:** a segurança por linha libera o que é público para todo membro (contratos, relatórios, itens, verbetes, boatos). Do resto, cada um só lê o que é seu: personagens, reservas, créditos, mensagens, compras e assinatura.
- **Perfis:** o jogador só lê o próprio perfil. O nome dos mestres vem de `guild_master_names()`.
- **Mensagens automáticas:** gatilhos no banco geram as mensagens do jogador. São oito tipos: `reservation`, `cancellation`, `vacancy`, `reward`, `level`, `purchase`, `sheet` e `notice` (avisos gerais).

**Fluxo de uma migração:**
1. Crie o arquivo em `supabase/migrations/AAAAMMDDHHMMSS_nome.sql`.
2. Ela precisa ser compatível com o site em produção: só acrescenta, sem renomear nem remover nada que o front atual use. O preview da Vercel usa o banco de produção.
3. Não use `begin;` nem `commit;`. Quem aplica abre a transação.
4. Escreva o script de verificação em `supabase/tests/rodada-N.sql`, com contas fictícias, `set local role authenticated`, `request.jwt.claims` e `rollback` no fim.
5. Entregue sem aplicar. Depois de aplicada, renomeie o arquivo para a versão que o Supabase registrou.

## Regras do jogo (regulamento da Guilda)

- **PEG** (Pontos de Experiência da Guilda) substitui o XP. O mestre dá de 0 até a dificuldade do contrato: fácil 1, média 2, difícil 3, mortal 4.
- **Presença** é marcada pelo mestre e não depende do PEG. Presente pode receber 0 PEG e ouro. Ausente não recebe nada e perde o crédito da reserva.
- **Sessão que não aconteceu:** só ADM e Super ADM cancelam, com motivo e depois do fim previsto. Volta só o crédito gasto no mês corrente.
- **Níveis** pela tabela de PEG: `0, 6, 14, 24, 36, 50, 66, 84, 104, 126, 150, 176, 204, 234, 266, 300, 336, 374, 414, 456`. Os pontos não são descontados ao subir.
- **Reserva:**
  - gasta 1 crédito do plano;
  - cancelamento até 24 horas antes, com devolução do crédito se for do mesmo mês;
  - contrato lotado tem fila de espera.
- **Planos mensais:** Aventureiro (2 créditos, R$ 59,90), Explorador (4, R$ 109,90), Veterano (6, R$ 149,90) e Lendário (ilimitado, R$ 199,90).
- **Crédito do mês:** sai sozinho do plano registrado na Administração, uma vez por mês, na primeira leitura ou reserva.
  - Lançamento manual nunca é alterado, e troca de plano vale no mês seguinte.
  - Sem plano, em atraso, cancelado ou com vencimento passado não recebe.
- **Staff não paga.** Mestre, ADM e Super ADM têm o Lendário de cortesia. A regra vale pelo cargo no momento da ação, e não pela assinatura.
- **Mestre também é jogador.** Mas ninguém reserva o próprio contrato, revisa a própria ficha ou dá recompensa ao próprio personagem.
- **Assinatura** em `guild_subscriptions`, com as situações `active`, `past_due` e `canceled`. Fora de `active`, o jogador comum não faz reserva nova, mas cancela e joga as reservas que já tem.
- **Boatos:** qualquer membro conta. Só o Super ADM confirma ou contesta.
- **Biblioteca:** só o Super ADM cria e edita verbetes (ciclo 19). A ADM lê.
- **Lançamento manual de ouro e PEG** (ciclo 19): só ADM e Super ADM, com motivo, fora de sessão. Nunca negativo, o nível não desce e ninguém lança no próprio personagem.

- **Super ADM:** sempre resta pelo menos um ativo. O autenticador será obrigatório depois que todos cadastrarem.

**Mural (no ar desde 25/12/2026):**
- O contrato tem um nível de sessão e aceita personagens de 1 nível abaixo a 1 acima. A faixa (Iniciantes 1–4 etc.) vira só um rótulo. Contrato antigo, sem nível, segue pela faixa.
- Reservar exige a ficha pronta para jogar, mas não aprovada. Pronta significa PV máximos e PV atuais preenchidos.
- ADM e Super ADM corrigem falta lançada por engano: vira presença sem recompensa, com motivo.

**Ligadas em 25/12/2026, com o ok do Guilherme** (interruptores em `private.guild_features`):
- Cancelamento com devolução do crédito até **24 horas** antes. Depois disso, não dá para cancelar.
- Link da chamada e instruções da sessão, visíveis só para inscritos, o mestre do contrato e a administração.
- Ninguém reserva duas mesas no mesmo horário.
- Inscritos veem personagem, classe e nível uns dos outros.
- Item da mochila pode ser marcado como usado.
- Mudar só os PV atuais não manda a ficha para revisão.
- Devolução de compra em até 24 horas, se o personagem não jogou depois. Compra anterior a 25/12/2026 não entra.
- Promoções com prazo no mercado (`promotions`), criadas pela administração. Vale o maior desconto, sem somar.
- Chamados de suporte (`support`): só quem abriu, ADM e Super ADM leem.
- Conversa do contrato com denúncia (`contract_chat`, `chat_complaints`): só inscritos e o mestre conversam. A administração só lê se houver denúncia, com o chamado aberto e a leitura registrada; quem participou da mesa não atende, e os participantes não sabem quem denunciou.

**Do mestre e da administração, ligadas em 26/12/2026:**
- Remarcar contrato com inscritos ou fila (`reschedule`), com motivo e aviso. A nova data fica entre 24 horas e 1 ano. Quem já estava inscrito cancela até o início, e o crédito volta mesmo sendo de outro mês, também se o contrato for cancelado depois.
- Um mestre não tem duas mesas no mesmo horário (`gm_no_overlap`).
- Só ADM e Super ADM corrigem PEG e ouro lançados errado (`reward_fix`), com motivo. O nível não desce, e ninguém corrige o próprio personagem.
- ADM e Super ADM mudam nome e preço de item (`item_edit`). Compra já feita não muda.
- O ADM cria conta de jogador, sem ver a lista de contas nem mudar cargos. Não tem interruptor: vale pela Edge Function.

**Mesa virtual (no ar desde 26/12/2026):**
- O jogador arrasta o boneco; tocar numa casa não move. Setas na tela ou no teclado são a alternativa.
- O deslocamento da ficha só avisa. Quem decide é o mestre.
- Uma marcação por pessoa, vista por todos na mesa por 5 minutos ou até a mesa fechar. O mestre limpa todas.

**Desligadas no banco.** Ligar é decisão do Guilherme:
- Desistir depois do prazo, liberando a vaga sem devolver o crédito (`late_withdraw`). Ele deixou de fora em 25/12/2026.
- Regulamento e política de privacidade com aceite (`terms`). Aprovado, mas só liga depois de publicar os textos completos.

**Em discussão, desligado:** bloquear novas reservas até o fim do mês depois de 3 faltas. O Guilherme está avaliando com um interessado no projeto. Não ligue nem mostre essa regra sem o ok dele.

**Em espera, não construir:** limite de duas fichas ativas e aposentar ou excluir personagem. O Guilherme vai debater com o pessoal.

## Situação atual

Em 26/12/2026. Detalhes em `docs/company/STATUS.md`.

- **No ar:** V0.25.0 (PR #26), arrastar e marcar na mesa virtual. Antes, V0.24.0 (PR #25), as cinco regras do mestre e da administração. Antes, V0.23.0 (PR #24), inscritos do contrato para o mestre e telas do jogador sem caixas. Antes, V0.22.1 (PR #23), ficha, Salão no celular e Perfil com linhas no lugar de caixas. Antes, V0.22.0 (PR #22, merge `724aab7`), última revisão do jogador e conversa com denúncia, ligada em 25/12/2026. Antes, V0.21.0, primeira etapa do mestre.
- **Banco:** em 25/12/2026 foram aplicadas `20261225183423` (denúncia) e `20261225183703` (avisos e limites de 10 boatos e 10 personagens por conta em 24 horas). Em 26/12/2026, `20261226004539` (compra repetida, devolução e aviso de vaga), lida e aprovada pelo Guilherme, `20261226011359` (ciclo 17) e `20261226022241` (marcações da mesa).
- **Escrita e não aplicada:** `20261225120000_guild_ciclo4_mfa_super_adm`, só depois que todos os Super ADM cadastrarem o autenticador.
- **Próximo:** histórico da administração e separação do `MasterScreen`.
- **Desligados:** desistência depois do prazo (em debate), regulamento com aceite e punição por faltas.
- **Falta o Guilherme:** confirmar a nova redação das regras 1 e 2 (`DECISIONS.md`), registrar o plano dos jogadores e cadastrar os autenticadores.
- **Falta provar no site real:** mesa com duas pessoas, criação de personagem e o arquivo de agenda (.ics).
- **Dependem de aprovação da chefia:** pagamento pelo Asaas, tarefa agendada com e-mail (confirmação da reserva 3 horas antes) e armazenamento de imagens (retratos).

## Relatório de cada etapa

No fim de cada etapa, mande:
- o que foi feito e o que ficou de fora, com o motivo;
- o resultado de `npm run build`;
- as capturas pedidas (390 e 1440 px);
- a confirmação de que não há rolagem horizontal em 360 e 390 px;
- o checklist do VTT;
- a contagem de linhas de `usePortalFeature.tsx`;
- os links do commit, do pull request e do preview da Vercel.
