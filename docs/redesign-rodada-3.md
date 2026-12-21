# Lanterna — Rodada 3

## Etapa A — camada de acabamento (aprovada, com correções concluídas)

Base: `main @ ea7353a`. Branch: `redesign/rodada-3`. PR: [#2](https://github.com/GuilhermeCalifoni-code/Guilda-de-Thal-Maren/pull/2).
Sem merge. Etapas A e B concluídas; C e D não iniciadas.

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

**Revisão:** a Etapa A foi aprovada, com os ajustes registrados abaixo.


## Correções solicitadas da Etapa A

Commit separado, publicado antes da implementação de B: `1c4bf2a`.

- Sheet: foco no h2 com tabindex -1 em desktop e celular; Esc nos dois tamanhos; retorno ao elemento que abriu, alternativamente ref/seletor informado ou main. O botão Ver escudo permanece na demonstração. Testes via teclado e clique no Fechar verificam document.activeElement.
- ToastRegion: um provider no layout, regiões status/alert persistentes e vazias no início; 5 s para aviso simples e 8 s com ação. Hover e foco suspendem o timer; ao sair, uma nova contagem começa.
- Skeleton: aria-hidden nos blocos; área com aria-busy e um único texto Carregando… acessível ao leitor de tela.
- Integração em B: o host DOM das regiões vivas é movido, sem recriar as regiões, para o diálogo nativo aberto no celular; assim a ação do toast permanece acessível na folha. A mudança de produto na coluna desktop também atualiza o foco para o novo título e restaura o novo acionador ao fechar.

## Etapa B — cinco telas (concluída; aguarda revisão)

- Branch: `redesign/rodada-3`, [PR #2](https://github.com/GuilhermeCalifoni-code/Guilda-de-Thal-Maren/pull/2), sem merge.
- Preview Vercel do commit de implementação `98a168d`: [abrir](https://guilda-thalmaren-8a4f4gf7z-guilhermecalifoni-codes-projects.vercel.app/) — estado READY. A autenticação normal está mantida; fixtures de dados são exclusivos do ambiente local.
- Commits da implementação de B: `5bea76b` (componentes compartilhados, helpers e tokens), `98a168d` (cinco telas, rotas e mock). Os checks e este relatório ficam em commit separado.

### Entregas

| Tela | Implementação e verificação |
| --- | --- |
| B1 Mercado | Seis categorias, busca, filtro de bolsa, personagem ativo compartilhado com Contratos, estoque, descontos e quantidades da mochila. Compra com confirmação, guarda contra chamadas simultâneas, exatamente os parâmetros existentes de buy, invalidação de ouro/estoque/inventário, toast com Ver ficha, erro de preço com atualização. Folha lateral ou modal. |
| B2 Biblioteca | Seções/contagens, pesquisa e deep link, leitura com Alegreya, capitular, sprite com degradê, citações, anterior/próximo e até seis ligações por título inteiro normalizado. Criação e edição por admin/super admin, preservando RPCs e ações. |
| B3 Boatos | Filtros/contagens, estados visuais, texto de leitura e tempo relativo. Seu relato somente para o autor; criação/edição e revisão pelas permissões existentes; contestação confirmada. |
| B4 Crônicas | Linha do tempo por mês, resumo e narrativa integral, resultado neutro para valores desconhecidos, busca e estatísticas, rota de leitura por missão. |
| B5 Mensagens | Grupos Hoje/Esta semana/Antes, tipos e links de contratos, distinção lida/não lida, notifications_read e contador sincronizado no cabeçalho, estado vazio. |

### Mock e capturas

`VITE_MOCK=1 npm run dev` continua aceitando `?mock=player` e `?mock=gm`. Cenários adicionais para reproduzir todos os estados: `?mock=r3`, `?mock=r3_empty`, `?mock=r3_no_character`, `?mock=r3_price_error`, `?mock=r3_gm` e `?mock=r3_super_admin`. Incluem desconto, falta de ouro, estoque zero, posse, compra em trânsito, falha de preço, três estados de boatos, quatro resultados de crônica (incluindo neutro) e avisos lidos/não lidos. Operações mock atualizam o estado e registram a chamada RPC para verificar seu contrato. Não há escrita em Supabase nos checks.

`node scripts/check-round-3-b.mjs` gera `shots/rodada-3/b/` (56 PNGs):
- 40 capturas principais: 5 telas × dados/vazio × 360×844, 390×844, 768×900, 1440×900;
- 8 detalhes adicionais: Biblioteca e Crônicas nas quatro larguras;
- 8 de compra: disponível, falta de ouro, esgotado, ocupado, sucesso, erro em 1440×900; disponível e sucesso em 390×844.
As 48 verificações de páginas/detalhes passaram sem overflow horizontal; somente os chips têm rolagem interna intencional. Os PNGs são de viewport indicado no nome, em página inteira, salvo os estados de compra (viewport exato).

### Verificação final

Comandos executados sequencialmente:
```sh
VITE_SUPABASE_URL=https://fixture.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=fixture npm run build
node scripts/check-round-3-a.mjs
node scripts/check-round-3-b.mjs
npm run check:stage-a
npm run check:stage-b
node scripts/check-round-2.mjs
```

- Build: 66 testes aprovados, 0 falhas; TypeScript OK; React Router de produção verificado. Bundle JS principal 624,66 kB (gzip 186,62 kB). Avisos anteriores sobre tamanho de chunk e diretivas React Query permanecem.
- Etapa A (repetição): 360, 390, 430 e 1440; teclado e restauração de foco, regiões persistentes, timers e pausa, demonstrações player/gm. Contraste mínimo 6,87:1 nas combinações medidas do showcase e alvos ≥44×44 px.
- Contraste das cores de texto das novas telas (tokens text, text-2, muted, brass-hi, ok-text, warn e danger nas três superfícies sólidas): mínimo 6,54:1. Não é uma medição pixel a pixel de texto sobre a imagem de capa.
- Etapa B:
```
360px: 5 telas com/sem dados + 2 detalhes, zero overflow de página
390px: 5 telas com/sem dados + 2 detalhes, zero overflow de página
768px: 5 telas com/sem dados + 2 detalhes, zero overflow de página
1440px: 5 telas com/sem dados + 2 detalhes, zero overflow de página
Mercado: preço/estoque/ouro/inventário, confirmação, compra única, atualização e erro de preço OK
Mercado celular: aviso acionável dentro da folha modal OK
Biblioteca: ligação, citações, deep link, criação/edição admin e restrição a jogador OK
Boatos: criação, filtros, confirmação e contestação super admin OK
Crônicas: agrupamento, busca e leitura; Mensagens: leitura por teclado, link e contador sincronizado OK
Mock player e gm: cinco telas acessíveis
40 capturas principais, 8 detalhes, compra e fluxos verificados; nenhum erro JS.
```
- Regressão das Rodadas 1/2: URL/F5, guardas, cache, login, MFA, perfil, salão, contratos, especialização e ficha; 18/18 rotas/estados em cada largura de 360, 390 e 430 px.
- Checklist VTT original, repetido após B:
```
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
VTT: reentrada após horário de início, sem cabeçalho OK
```
- `usePortalFeature.tsx`: 237 → 237 linhas, teste de congelamento aprovado. Nenhuma mudança em arquivos VTT, sala dos mestres, administração, acessos, RPC, banco, migrations, serviços, dependências ou infraestrutura durante B. 
- Testes de integração em mock; nenhuma compra, edição ou marcação de aviso real foi feita como validação.

### Desvios e decisões conservadoras

- O canvas "Thal'Maren — direções visuais" não estava acessível no ambiente nem foi localizado pelo título; as cinco telas seguem a especificação textual e os tokens aprovados. A revisão de fidelidade aos seis quadros fica para o responsável pelo produto.
- Crônicas: não foi acrescentado o filtro "Só com meus personagens": as reservas não estavam carregadas na tela, e a regra B4 orienta omitir nesse caso. 
- Mercado: reaproveita a consulta de inventário já existente para obter "Você tem N"; nenhuma RPC ou endpoint novo. A confirmação de compra existente foi preservada. 
- O identificador "Registro N" da Biblioteca é a posição do verbete na coleção ordenada, pois não há número de registro persistido. A semana de Mensagens inicia segunda-feira no fuso de São Paulo.
- No celular a situação de estoque pode ficar abaixo do preço, para preservar legibilidade. O catálogo permite olhar sem personagem; a compra desabilitada tem motivo explícito.
- Foram atualizados somente os seletores de prontidão e a exceção de rolagem interna dos chips nos checks antigos; os testes funcionais do VTT permaneceram intactos.

**Pausa obrigatória:** Etapa B entregue para revisão. Não iniciar C ou D e não fazer merge sem nova autorização.
