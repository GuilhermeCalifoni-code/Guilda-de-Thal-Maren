# Lanterna — Rodada 3

## Etapa A — camada de acabamento (aprovada, com correções concluídas)

Base: `main @ ea7353a`. Branch: `redesign/rodada-3`. PR: [#2](https://github.com/GuilhermeCalifoni-code/Guilda-de-Thal-Maren/pull/2).
Sem merge. Etapas A, B e C aprovadas. Etapa D concluída, aguardando revisão final.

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

## Etapa B — cinco telas (aprovada, com correções concluídas)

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
- O identificador "Registro N" da Biblioteca é a posição do verbete na coleção ordenada, pois não há número de registro persistido. Na entrega original, Mensagens usava semana civil de São Paulo; substituída na revisão por grupos de dias do calendário (abaixo).
- No celular a situação de estoque pode ficar abaixo do preço, para preservar legibilidade. O catálogo permite olhar sem personagem; a compra desabilitada tem motivo explícito.
- Foram atualizados somente os seletores de prontidão e a exceção de rolagem interna dos chips nos checks antigos; os testes funcionais do VTT permaneceram intactos.

**Revisão:** B aprovada, com os ajustes registrados abaixo.


## Correções solicitadas da Etapa B

Commit independente, publicado antes de C: `06615dc`.

- Mensagens: Hoje, Ontem, Últimos 7 dias (2 a 7 dias atrás no calendário local), Antes; grupos vazios omitidos. O teste fixa segunda-feira, 21/12/2026 às 11h em São Paulo e inclui domingo à noite, sábado, limites de 7/8 dias e 10 dias atrás.
- Crônicas: reserva fixa de 180×120 px, alinhada ao topo. O componente recorta o frame do sprite de arte original por escala proporcional de cobertura, limitada a 1x das dimensões intrínsecas, centrando a imagem/frame em surface-2. Painel desktop com total em destaque e rótulo/número na mesma linha.
- Mercado: Voltar e Esc devolvem foco ao botão de compra; confirmação aguarda o refetch e devolve foco ao botão atualizado (também em erro de preço); se ele ficou indisponível, foco no título. Mock `r3_last_stock` e testes de navegador para última unidade no desktop e celular.
- Build: 67 testes unitários aprovados, incluindo o caso civil de agrupamento; check de navegador B aprovado antes da limpeza.

## Etapa C — limpeza do CSS legado (aprovada)

Commit de implementação: `62002ba`. Branch `redesign/rodada-3`; PR #2 aberto, sem merge.

### Auditoria e extração

- `scripts/css-usage.mjs` usa o parser TypeScript e PostCSS já instalados no projeto. Procura classes nas strings de TSX, incluindo concatenações, condicionais e template chunks; procura em outros fontes e HTML adicionalmente. O relatório JSON registra arquivo/linha/função, expressões dinâmicas, evidências e cada seletor com classificação.
- Modo padrão é relatório (dry run); `--apply` executa o plano sobre a base pré-limpeza e recusa repetir a extração caso o arquivo administrativo já exista. Seletores só são removidos se uma classe necessária está ausente, ou se todas as alternativas positivas de :is/:where estão ausentes. Não se usam :not, :has, atributos ou classes de dúvida como prova de remoção.
- 151 classes com uso literal, 259 sem referência literal e 36 na lista de dúvida. Foram removidos 1.229 seletores comprovadamente sem uso e movidos 229 para `src/styles/legacy-admin.css`. Foram preservados 224 seletores com classes dinâmicas nos arquivos originais; os demais seletores com dúvida que são exclusivos das áreas administrativas podem ser movidos intactos. Nenhuma classe de dúvida foi eliminada, nem qualquer seletor contendo uma delas foi removido.
- A extração mantém regras exclusivas aos componentes administrativos, incluindo as usadas pelos helpers comprovadamente exclusivos. Importação somente em MasterScreen, AdminScreen e Accounts; como as rotas atuais são importadas estaticamente, o Vite ainda concentra o CSS no bundle principal (sem nova estratégia de lazy-loading). O comentário no novo arquivo marca sua remoção futura.
- Nenhum arquivo legado ficou vazio. `vtt.css` foi excluído da auditoria/limpeza e teve SHA-256 idêntico antes/depois. Nenhuma alteração em código VTT, banco, RPC, infraestrutura, dependências ou hook congelado.

### Tamanho do CSS por arquivo

Valores de tamanho no fonte, em bytes (não minificado):

| Arquivo | Antes | Depois | Seletores removidos | Seletores movidos |
|---|---:|---:|---:|---:|
| `game.css` | 67.198 | 15.901 | 478 | 31 |
| `codex.css` | 31.669 | 17.460 | 137 | 12 |
| `login.css` | 28.403 | 3.643 | 261 | 0 |
| `immersion.css` | 27.512 | 12.492 | 112 | 51 |
| `portal.css` | 19.880 | 2.816 | 98 | 108 |
| `vtt.css` | 12.259 | 12.259 | 0 | 0 |
| `style.css` | 11.888 | 6.564 | 65 | 0 |
| `home.css` | 11.153 | 2.233 | 78 | 27 |
| `styles/legacy-admin.css` | 0 | 22.116 | — | recebe 229 |
| **Total legado (incluindo VTT)** | **209.962** | **95.484** | **1.229** | **229** |

Arquivo CSS principal minificado do build, medido em bytes com gzip padrão do Node/Vite:

| Métrica | Antes (após correções B) | Depois C | Redução |
|---|---:|---:|---:|
| CSS sem gzip | 227.866 B (227,87 kB) | 135.506 B (135,51 kB) | 40,53% |
| CSS gzip | 46.818 B (46,82 kB) | 27.156 B (27,16 kB) | 42,00% |

### Lista de dúvida

A lista abaixo foi conservada; o JSON da auditoria identifica as ocorrências e os seletores correspondentes, incluindo as combinações não removidas.

`art-0`, `art-1`, `art-2`, `art-3`, `art-4`, `art-5`, `art-6`, `art-7`, `diff-1`, `diff-3`, `diff-4`, `lore-entry`, `lore-row`, `peg-line`, `room-accounts`, `room-admin`, `room-home`, `room-library`, `room-market`, `room-master`, `room-missions`, `room-notifications`, `room-stage`, `rumor-grid`, `rumor-scroll`, `tone-confirmed`, `tone-contested`, `tone-deadly`, `tone-easy`, `tone-hard`, `tone-medium`, `tone-rumor`, `vtt-mobile-map`, `vtt-mobile-sheet`, `vtt-mobile-tabs`, `vtt-mobile-tools`.


Também foram preservados seletores complexos sem prova de ausência de classe necessária, regras sem classe, keyframes e as classes literais de componentes legados que ainda existem no TSX. O comportamento com prefixos/sufixos foi tratado conservadoramente, inclusive onde há coincidências textuais.

### Comparação visual

```sh
SHOTS_STAGE=c-antes npm run shots
SHOTS_STAGE=c-depois npm run shots
python scripts/compare-shots.py --before c-antes --after c-depois --diff c-diff
```

- 34 pares principais: 16 rotas/estados em 1440×900 e 390×844, mais salão 1280×800 e 1920×1080. Inclui VTT jogador e mestre. Mantidas as máscaras rasterizadas da Rodada 1, pela interseção das áreas visíveis e proteção do foreground, limite exclusivo de 0,05% dos pixels não mascarados.
- 33 pares idênticos pixel a pixel; um par não idêntico, aprovado manualmente: login desktop, 17 pixels de diferença fora das máscaras (0,003573%, diferença máxima de 1 nível RGB, borda/serrilhado de campos). Sem diferença de layout, cor intencional ou texto. Imagem de diferença: `shots/c-diff/1440x900/login.png`.
- Todos os pares de Mestres, Administração, Gestão de acessos e ambos os modos do VTT principais foram idênticos sem precisar de máscaras.
- Verificação adicional de profundidade (22 pares): topo, meio, fim, gerenciar contrato (Mestres com perfil admin, pois o fixture gm não tem contratos próprios), editar cargo em Acessos. 22/22 idênticos pixel a pixel, com os mesmos critérios. Capturas em `shots/c-staff-antes` e `shots/c-staff-depois`; relatório em `shots/c-staff-diff/report.json`.
- Comandos extras: `SHOTS_STAGE=c-antes SHOTS_STAFF_DEPTH=1 SHOTS_ONLY=mestres,admin,acessos SHOTS_DIR=shots/c-staff-antes npm run shots`, análogo para c-depois, então `python scripts/compare-shots.py --before c-staff-antes --after c-staff-depois --diff c-staff-diff`. A referência extra foi reproduzida no workspace original com os arquivos pré-limpeza restaurados temporariamente; uma tentativa em diretório separado não carregou as fontes locais, então foi descartada.
- Na verificação adicional foi detectada uma mudança na altura do textarea mobile após a extração: a regra `.portal-form textarea { font-size: 16px }` originalmente vinha depois de `.dashboard textarea { font: inherit }`. Como o novo CSS é importado mais cedo, a regra de 16px foi relocada como `.dashboard .portal-form textarea` na media de 500px para preservar a precedência. Nenhum valor ou estilo visual foi redesenhado; a repetição confirmou igualdade. A exceção explícita consta do JSON da auditoria.
- No total 56 pares aprovados, 55 idênticos pixel a pixel. Capturas, máscaras, JSON de auditoria e comparações, log de build e testes no pacote de evidências.

### Verificação funcional

Comandos executados após a última correção da cascata:

```sh
VITE_SUPABASE_URL=https://fixture.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=fixture npm run build
node scripts/check-round-3-a.mjs
node scripts/check-round-3-b.mjs
npm run check:stage-a
npm run check:stage-b
node scripts/check-round-2.mjs
```

- 67/67 testes unitários aprovados; 0 falhas. TypeScript e build Vite aprovados, versão de produção do React Router verificada. Avisos preexistentes de chunk JS e diretivas React Query permanecem.
- Check A: foco, teclado, toast, movimento reduzido e contraste/alvos de toque aprovados.
- Check B: 48 verificações responsivas sem overflow de página; compra, devolução de foco em Voltar/Esc, erro, sucesso e última unidade; regras e ações de Biblioteca/Boatos/Crônicas/Mensagens aprovadas. 
- Rodadas 1 e 2: rotas, cache, login/MFA, salão, reservas, edição/perícias e fichas aprovados. 18/18 rotas/estados em cada largura 360, 390 e 430.
- VTT, checklist original:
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
- `usePortalFeature.tsx` permanece com 237 linhas.
- [Preview Vercel da implementação](https://guilda-thalmaren-6iv3eufwz-guilhermecalifoni-codes-projects.vercel.app/) — `62002ba`, READY. Os testes são em fixture local, sem transações reais.

**Revisão:** Etapa C aprovada, com dois ajustes antes de D. O responsável conferiu 32 capturas idênticas (16 telas × 1440 e 390 px), incluindo mestres, administração, acessos e VTT.

## Correções solicitadas após a Etapa C

Commit separado, anterior a D: `d37c3a3`.

- `civilDay()` usa o calendário de America/Sao_Paulo. `relativeTime()` e `groupNotices()` compartilham esse cálculo e, em Mensagens, a mesma referência de agora por renderização. No mesmo dia, minutos/horas decorridos; dia anterior, "ontem"; 2–6 dias, "há N dias"; de 7 a 29, semanas; a partir de 30, data curta. Futuro permanece "agora"; data inválida permanece "Data indisponível".
- Segunda-feira 21/12/2026, 11h em São Paulo: domingo 20/12 às 18h → **Ontem / ontem**; sábado 19/12 às 18h → **Últimos 7 dias / há 2 dias**. Testes também cobrem a virada da meia-noite local, limites de 7 e 30 dias e relógio adiantado.
- Crônicas: janela 180×120 px, sprite 640×720 px, quadro 320×180 px, escala 2/3. O sprite fica 426,667×480 px; cada quadro, 213,333×120 px. O fundo recorta 25 px de cada lado no quadro original (270×180 px úteis); os deslocamentos verticais são exatamente 0, -120, -240 e -360 px. Não há repetição do sprite nem recorte fora do quadro; a imagem original não foi alterada. A pequena faixa clara na base da arte 2 pertence aos pixels do próprio quadro no arquivo original; não é um quadro vizinho renderizado pela interface.
- Novo fixture isolado `?mock=r3_art` com os oito relatos de teste. `node scripts/check-round-3-art.mjs` valida os oito índices, dimensões, posição, escala, limites e alinhamento; captura real da tela inteira em 1440×1980: `shots/rodada-3/d/artes-cronicas-1440.png`. Geometria em `artes-cronicas-geometria.json` no pacote de evidências.
- Build antes de D: 77/77 testes, TypeScript e Vite aprovados.

## Etapa D — verificação final (concluída; sem merge)

Implementação: `9fbbee0`.
[Preview Vercel V0.12.0](https://guilda-thalmaren-1174bmqoh-guilhermecalifoni-codes-projects.vercel.app/) — deployment READY do commit de implementação.
[PR #2](https://github.com/GuilhermeCalifoni-code/Guilda-de-Thal-Maren/pull/2) aberto, branch `redesign/rodada-3`.

### Entregas e testes

- Rodapé mostra V0.12.0. A versão do pacote e lockfile permanecem intactas: a revisão pediu apenas o rodapé.
- Reforçada somente a precedência do anel de foco da Lanterna nas cinco telas, na folha modal mobile e no toast: 2 px sólido em `--ln-brass-hi`. O teste de navegador identificou que a folha mobile tinha prioridade antiga em `--ln-brass`; a correção não altera o VTT nem as telas administrativas.
- `npm run build`: 77/77 testes, 0 falhas, TypeScript aprovado, Vite aprovado, React Router de produção confirmado. Testes cobrem tempo relativo, prioridade/valor faltante de Mercado, ligações com acentos e palavras inteiras, agrupamento por mês, tipos de Mensagens (inclusive desconhecidos) e agrupamento civil, além dos testes históricos.
- `scripts/check-round-3-d.mjs`: 1440×900 e 390×844, aquisição completa de item via Tab/Enter (incluindo confirmação e devolução de foco), abrir verbete via Tab/Enter, filtrar boatos via Tab/Espaço e marcar mensagens lidas via Tab/Enter. Não há clique ou foco programático nesses testes. Anel visível verificado por estilo computado, incluindo os controles intermediários percorridos nas cinco telas. As Mensagens exibiram domingo e sábado nos grupos/horários corretos com relógio fixo. Folha, toast e card do Mercado sem animação, transição ou transform com movimento reduzido; skeleton, chips e demais comportamentos cobertos também pelo check A. Capturas do foco e de Mensagens nas duas larguras.
- Check A: 360/390/430/1440 px, alvos ≥44×44, contraste mínimo medido 6,87:1, foco/retorno, regiões de toast, pausa e timers, movimento reduzido, nenhum erro JS.
- Check B: 48 verificações (40 telas cheias/vazias + 8 detalhes), sem overflow de página, compra, última unidade, erro, Biblioteca, Boatos, Crônicas, Mensagens, perfis player e gm; nenhum erro JS.
- Check Rodada 1 A/B: rotas, autenticação, MFA, navegação por papel, cabeçalho, salão e mesa aberta/fechada/ausente; aprovado. Check Rodada 2: 18/18 rotas/estados em cada largura 360/390/430 px, zero overflow externo; reserva, ficha, perícia, especialização, gravação e reentrada na mesa aprovadas.
- `usePortalFeature.tsx`: 237 → 237 linhas, teste de congelamento de linhas e bytes aprovado. Sem alteração no hook.

### VTT — checklist repetido ao fim de D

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

Arquivo `src/vtt.css` com o mesmo Git blob `0227762f3978127516e0c99115354c45e8503dc9`. Não foram alterados arquivos VTT nem suas RPCs. Os testes usam fixture local, sem comprar, editar fichas ou gravar dados reais.

### CSS final

| Métrica | Antes C | Final D | Redução |
|---|---:|---:|---:|
| CSS legado nos fontes | 209.962 B | 95.484 B | 54,52% |
| Bundle CSS minificado | 227.866 B | 135.515 B | 40,53% |
| Bundle CSS gzip (Node zlib padrão) | 46.818 B | 27.194 B | 41,92% |

A diferença de D sobre C é de +9 B minificados e +38 B gzip, incluindo o recorte explícito das Crônicas e o foco. Permanecem 1.229 seletores removidos com evidência, 229 movidos, classes de dúvida preservadas. Avisos preexistentes de chunk JS (>500 kB) e diretivas React Query não foram tratados por não fazerem parte desta rodada.

### O que ficou de fora / decisões

- Canvas de direções visuais inacessível no ambiente; execução baseada no texto e tokens, com aprovação das etapas A–C pelo responsável.
- Filtro "Só com meus personagens" em Crônicas omitido conforme condição B4 (reservas não carregadas nessa tela), sem introduzir mecanismos de dados.
- Sem redesenho de mestre, admin, acessos ou VTT, sem mudanças em banco, migrations, RPCs, dependências ou infraestrutura. Não houve merge.
- Evidências da Rodada 3 D incluem logs dos 7 checks de navegador, build, capturas da arte (0–7), foco e calendário em Mensagens; disponíveis no pacote final.

**Pausa final:** Rodada 3 concluída; aguarda revisão e autorização de merge.
