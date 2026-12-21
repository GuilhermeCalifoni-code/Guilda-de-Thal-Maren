# Lanterna — Rodada 3

## Etapa A — camada de acabamento (concluída; aguarda revisão)

Base: `main @ ea7353a`. Branch: `redesign/rodada-3`. PR: [#2](https://github.com/GuilhermeCalifoni-code/Guilda-de-Thal-Maren/pull/2).
Sem merge. Etapas B, C e D não iniciadas.

### Entregas

| Item | Implementação |
| --- | --- |
| A1 | Alegreya 5.3.1 (somente latin 400 normal e itálico), token `--ln-font-read`, aplicado ao trecho de leitura no mock. |
| A2 | `PageHeader`: Cinzel 38/28 px, apoio em `--ln-muted`, ação à direita e quebra em celular. |
| A3 | `FilterChips`: contagens, rolagem interna oculta, botões pressionados ou abas com painel, navegação por setas/Home/End. `SideNav`: seção ativa com filete latão de 2 px, seção vazia clicável. |
| A4 | `EmptyState`: descrição e ação opcionais, compatibilidade com chamadas existentes; cinco textos em `guildEmptyStates`. |
| A5 | `Skeleton`: card, lista e parágrafo, superfície 2 e brilho único, desativado em movimento reduzido. |
| A6 | `Toast`: sucesso/erro com role adequado, ação opcional, dispensa e timeout de 5 segundos. |
| A7 | `Sheet`: coluna sticky ≥1024 px; diálogo modal nativo na base abaixo de 1024 px, alça, fechamento, Tab circular, Esc e restauração de foco. |
| A8 | Durações 120/200/320 ms, curva ease-out, transições finitas; sem deslocamento em movimento reduzido. |
| A9 | `relativeTime`: unidades decorridas, pluralização, fallback para data curta em São Paulo, 19 casos novos de teste. |

### Página de demonstração

- Preview da Vercel, commit de implementação `c5c31e4`: [abrir mock UI](https://guilda-thalmaren-m0xrjxxy7-guilhermecalifoni-codes-projects.vercel.app/?mock=ui). Deploy READY; o log produz o chunk `UiShowcase`.
- Local: `VITE_MOCK=1 npm run dev`, então `/?mock=ui`, `/?mock=player&ui=1` ou `/?mock=gm&ui=1`.
- A demonstração é isolada, sem autenticar como um usuário fictício no preview. O build define o sinal somente quando `VERCEL_ENV=preview`; a autenticação mock continua exclusiva do servidor de desenvolvimento. Na produção o componente de demonstração e o fixture de autenticação foram eliminados do JS.
- Capturas geradas pelo check em `shots/rodada-3/a/` e entregues separadamente: componentes (página inteira, viewport 1440×900 e 390×844), folha aberta e aviso em ambos os viewports.

### Verificação

Comandos executados, com ambiente de fixture para o build:

```sh
VITE_SUPABASE_URL=https://fixture.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=fixture npm run build
node scripts/check-round-3-a.mjs
npm run check:stage-a
npm run check:stage-b
node scripts/check-round-2.mjs
```

Saída resumida do build:
```
ℹ tests 61
ℹ suites 0
ℹ pass 61
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
[plugin verify-production-router] Verified React Router production modules: 1
✓ built in 2.19s
```

Saída do check da camada:
```
360px showcase: largura OK; alvos ≥44×44; contraste mínimo 6.87:1
360px seção vazia: largura OK; alvos ≥44×44; contraste mínimo 6.87:1
360px folha aberta: largura OK; alvos ≥44×44; contraste mínimo 6.87:1
360px aviso: largura OK; alvos ≥44×44; contraste mínimo 6.87:1
360px: filtros, abas (setas/Home), zero clicável, folha, retorno de foco, avisos e ação OK
390px showcase: largura OK; alvos ≥44×44; contraste mínimo 6.87:1
390px seção vazia: largura OK; alvos ≥44×44; contraste mínimo 6.87:1
390px folha aberta: largura OK; alvos ≥44×44; contraste mínimo 6.87:1
390px aviso: largura OK; alvos ≥44×44; contraste mínimo 6.87:1
390px: filtros, abas (setas/Home), zero clicável, folha, retorno de foco, avisos e ação OK
430px showcase: largura OK; alvos ≥44×44; contraste mínimo 6.87:1
430px seção vazia: largura OK; alvos ≥44×44; contraste mínimo 6.87:1
430px folha aberta: largura OK; alvos ≥44×44; contraste mínimo 6.87:1
430px aviso: largura OK; alvos ≥44×44; contraste mínimo 6.87:1
430px: filtros, abas (setas/Home), zero clicável, folha, retorno de foco, avisos e ação OK
1440px showcase: largura OK; alvos ≥44×44; contraste mínimo 6.87:1
1440px seção vazia: largura OK; alvos ≥44×44; contraste mínimo 6.87:1
1440px folha aberta: largura OK; alvos ≥44×44; contraste mínimo 6.87:1
1440px aviso: largura OK; alvos ≥44×44; contraste mínimo 6.87:1
1440px: filtros, abas (setas/Home), zero clicável, folha, retorno de foco, avisos e ação OK
Mock player: demonstração e movimento único OK
Mock gm: demonstração e movimento único OK
Etapa A: todos os checks passaram; nenhum erro JavaScript.
```

Regressão das Rodadas 1 e 2 (checklists originais, sem alteração):
```
guarda de cargos: OK
Voltar e cache sem novas consultas: OK
VTT: reserva confirmada OK
VTT: movimento do token OK
VTT: régua OK
VTT: zoom OK
VTT: modificador, vantagem e desvantagem OK
VTT: chat OK
VTT: dano e cura OK
VTT: ficha completa OK
VTT: condições OK
VTT: foco sem cabeçalho e saída para o contrato OK
Etapa A: verificações funcionais concluídas.
Login: máscara da senha, Caps Lock, manter conectado, recuperação/contato, carregamento, erro e sucesso OK
Segurança: menu, senha, ativação/cancelamento de MFA, outras sessões e saída OK (fixture)
MFA: recuperação, código inválido e código correto OK
Perfil não validado: erro, repetição e saída OK
Cabeçalho: sete lugares e menu por cargo OK
Salão: links, seis dados vivos, personagem, mesa aberta/fechada/ausente e estado vazio OK
Mobile: arte do login oculta, faixa 220 px, navegação única, menus mutuamente exclusivos OK
Salão sem sobreposição: 1280x800
Salão sem sobreposição: 1440x900
Salão sem sobreposição: 1920x1080
Etapa B: verificações funcionais concluídas.
Contratos: ativo persistido e Mercado, busca, reserva/cancelamento confirmados, saldo, espera, encerrados OK
Especialização: contorno, preenchimento, proficiência exigida e remoção automática OK
Ficha: revisão solicitada, texto antigo, guard de navegação, 20 chaves, bônus e duas RPCs, abas OK
Ficha: falha parcial explicitada e rascunho retido OK
Ficha: conflito de edição bloqueado; alteração concorrente de PV preservada OK
Ficha: criação com matriz de atributos OK
VTT: reentrada após horário de início, sem cabeçalho OK
Largura 360px: 18/18 rotas/estados OK; 0 elementos fora do viewport; filtros e seletor OK
Largura 390px: 18/18 rotas/estados OK; 0 elementos fora do viewport; filtros e seletor OK
Largura 430px: 18/18 rotas/estados OK; 0 elementos fora do viewport; filtros e seletor OK
Produção: demonstração e fixture excluídas
Preview: demonstração disponível; fixture de autenticação excluída
```

- `usePortalFeature.tsx`: 237 → 237 linhas, teste de congelamento passando.
- Nenhum arquivo VTT, backend, migration, RPC, regra de autorização ou tela administrativa alterado.
- Nenhuma consulta/serviço/infraestrutura nova. Única dependência acrescentada: fonte solicitada.
- Contraste mínimo medido nas combinações de texto/fundo presentes no showcase, incluindo estados ativos/vazios, modal e toast: 6,87:1. Todos os controles do showcase medidos com ≥44×44 px. Chips são a única região da página que intencionalmente rola na horizontal.
- Build Vite: avisos preexistentes de directives do React Query e chunk principal acima de 500 kB; não houve erro. As primeiras execuções paralelas dos checks antigos sofreram limites de recursos/HMR; repetição sequencial concluída com sucesso.

### Desvios e decisões conservadoras

- `ontem` equivale a 24–47h59 decorridas, e 30 dias completos passam à data curta. Timestamp futuro por diferença de relógio vira "agora"; timestamp inválido vira "Data indisponível".
- Skeleton usa brilho de 320 ms uma única vez; sem loop. Um carregamento longo permanece estático.
- `Sheet` é montado pelo consumidor na coluna de detalhe. Em celular usa `dialog.showModal()`; as telas futuras devem montar/desmontar a folha e fornecer o evento de fechar.
- Toast reserva 96 px no celular (mais safe area); uma tela com barra mais alta fornece o deslocamento `--ln-toast-bottom` em CSS. Não há novas barras nas telas nesta etapa.
- O mock de componentes utiliza dados demonstrativos e callbacks locais, não o mock de compra/edição real. Os fixtures específicos das cinco telas entram nas respectivas implementações da Etapa B.
- A verificação visual nesta etapa é dos componentes, não dos seis quadros da Etapa B.

**Pausa obrigatória:** aguardar "pode seguir" antes de iniciar a Etapa B.
