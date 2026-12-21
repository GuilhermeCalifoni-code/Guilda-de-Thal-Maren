# Rodada 1 — relatório final das Etapas A e B

Projeto Guilda de Thal’Maren · branch `redesign/rodada-1` · base `ed6f377b9388f2b57155b707080c6bdaf5000ee4`.
**Resultado:** Etapa A aprovada pelo critério mascarado autorizado; Etapa B implementada e verificada no mock. Sem merge para main, deploy ou alteração de banco, RPC, serviços ou infraestrutura.

## 1. O que foi feito

### Etapa A — fundação
- Mock DEV + VITE_MOCK=1 com dados fictícios; isolamento conferido no build.
- Prettier aplicado em commit exclusivo de formatação.
- GuildPortal desmembrado em app, features, componentes e lib; utilitários extraídos.
- BrowserRouter, rotas parametrizadas, guardas por cargo e rewrite SPA; headers preservados.
- Quatorze hooks de recursos, staleTime de 30s, consultas por tela/cargo e invalidação específica.
- 15 URLs diretas e F5, guardas, voltar, seleção e cache verificados.
- Lista completa de VTT executada em mock.
- 30 pares de capturas em 1440×900 e 390×844; 30/30 aprovados com máscara raster autorizada.
- React Router de produção corrigido; hook usePortalFeature congelado por SHA-256.
- Build e testes concluídos sem tocar regras de negócio, migrations, functions ou contratos RPC.

### Etapa B — Lanterna (B1 a B9)
- B1: tokens Lanterna, contornos de foco, raios e espaçamentos dos novos componentes.
- B2: Cinzel 500/600 e Alegreya Sans 400/500/700 locais; títulos 38 px e mínimo 13 px nos textos visíveis das telas internas (exceto VTT, que não recebe a casca).
- B3: novos nomes dos lugares, sem ocorrência dos antigos no TS/TSX de interface.
- B4: cabeçalho único de 72 px com sete lugares, mensagens e badge, menu por cargo e menu mobile mutuamente exclusivo.
- B5: login de duas colunas, brasão, pintura, formulário e todos os estados; só mock ampliado para exercitá-los.
- B6: salão com pintura proporcional 1648×927 e seis pontos exatamente nas coordenadas prescritas, dados vivos, próxima mesa, PEG, ouro e créditos; faixa 220 px e cartões no mobile.
- B7: VTT sem novo cabeçalho; botão Sair da mesa volta ao contrato; lista de regressão repetida integralmente.
- B8: telas internas com fundo/títulos Lanterna, ajuste mínimo de legibilidade; miolo e regras preservados.
- B9: oito CSS anteriores mantidos; quatro CSS novos isolados em src/styles/lanterna/; nenhum !important novo.
- Build, 16 testes unitários, duas suítes Playwright e 32 capturas executados com sucesso.

## 2. Arquivos criados, alterados e removidos

Comparação cumulativa contra main, depois dos commits de implementação e teste (não inclui artefatos em shots, ignorados pelo Git).

**Criados:** `docs/redesign-rodada-1.md`, `scripts/check-stage-a.mjs`, `scripts/check-stage-b.mjs`, `scripts/compare-shots.py`, `scripts/raster-masks.mjs`, `scripts/shots.mjs`, `src/app/App.tsx`, `src/app/Layout.tsx`, `src/app/roles.ts`, `src/app/routes.tsx`, `src/app/shell/Header.tsx`, `src/app/shell/Icon.tsx`, `src/components/portal.tsx`, `src/dev/mockSupabase.ts`, `src/features/accounts/Accounts.tsx`, `src/features/admin/AdminScreen.tsx`, `src/features/archive/ArchiveScreen.tsx`, `src/features/auth/AccountSecurity.tsx`, `src/features/auth/AuthGate.tsx`, `src/features/characters/CharactersScreen.tsx`, `src/features/home/HomeScreen.tsx`, `src/features/library/LibraryScreen.tsx`, `src/features/market/MarketScreen.tsx`, `src/features/master/MasterScreen.tsx`, `src/features/missions/MissionsScreen.tsx`, `src/features/notifications/NotificationsScreen.tsx`, `src/features/rumors/RumorsScreen.tsx`, `src/features/usePortalFeature.tsx`, `src/features/vtt/GuildVtt.tsx`, `src/features/vtt/VttCharacterSheet.tsx`, `src/features/vtt/VttMapArt.tsx`, `src/lib/format.ts`, `src/lib/queries.ts`, `src/lib/rpc.ts`, `src/lib/rules.ts`, `src/lib/supabase.ts`, `src/lib/types.ts`, `src/styles/lanterna/hall.css`, `src/styles/lanterna/login.css`, `src/styles/lanterna/shell.css`, `src/styles/lanterna/tokens.css`, `tests/portal-feature-freeze.test.mjs`, `tests/rules-format.test.mjs`, `vite.config.ts`.

**Alterados:** `.gitignore`, `package-lock.json`, `package.json`, `src/auth-utils.d.mts`, `src/auth-utils.mjs`, `src/codex.css`, `src/game.css`, `src/home.css`, `src/immersion.css`, `src/login.css`, `src/main.tsx`, `src/portal.css`, `src/style.css`, `src/vtt-utils.d.mts`, `src/vtt-utils.mjs`, `src/vtt.css`, `vercel.json`.

**Removidos (movidos/desmembrados na A):** `src/AccountSecurity.tsx`, `src/GuildPortal.tsx`, `src/GuildVtt.tsx`, `src/Home.tsx`, `src/VttCharacterSheet.tsx`, `src/VttMapArt.tsx`, `src/supabase.ts`.

Na Etapa B especificamente: `src/app/shell/{Header,Icon}.tsx`, `src/features/auth/AuthGate.tsx`, `src/styles/lanterna/{tokens,shell,login,hall}.css` e `scripts/check-stage-b.mjs` são novos; App, Layout, roles, HomeScreen, ArchiveScreen, CharactersScreen, LibraryScreen, MasterScreen, MissionsScreen, NotificationsScreen, RumorsScreen, GuildVtt, VttCharacterSheet, mockSupabase, package.json/lock, check-stage-a e shots foram modificados. Nenhum arquivo removido na B. `usePortalFeature.tsx` não mudou (310 linhas; 8.372 bytes; SHA-256 `0999a3f73103c2fe4c09284dc891e4da3745d2abd3441f6ae6dca80ee3389877`).

Commits dos ajustes e da implementação:
- `77745f7` comparação mascarada.
- `783c4a4` React Router de produção.
- `2056e6c` congelamento do hook.
- `4e36c5f` identidade Lanterna.
- `9f4888b` testes e mock.

## 3. Tamanho do bundle (kB conforme Vite)

Todos os valores comparáveis abaixo são de builds de produção com URL/chave fictícias configuradas, mesmo modo e cliente Supabase incluído.

| Momento | JS | JS gzip | CSS | CSS gzip |
| --- | ---: | ---: | ---: | ---: |
| Base V0.11 | 476,42 | 136,75 | 168,73 | 36,54 |
| A, antes de corrigir Router | 547,60 | 160,30 | 168,73 | 36,54 |
| A, após Router | 546,30 | 159,80 | 168,73 | 36,54 |
| B final | 544,81 | 159,99 | 186,24 | 40,00 |

A correção do Router reduz 1,30 kB JS / 0,50 kB gzip: alias para a entrada ESM oficial `dist/production/index.mjs`; plugin verifica a origem dos módulos na geração do bundle. O aviso de **caminho development** foi eliminado. A frase "You should call navigate()" está presente no código oficial de produção e não foi removida artificialmente. Permanecem avisos não bloqueantes de diretiva `use client` (inclusive no Router de produção e TanStack) e chunk acima de 500 kB. As cinco fontes WOFF2 latinas somam 101,86 kB; também são emitidas alternativas WOFF. Sem credenciais reais nem chamadas ao banco no build/teste.

## 4. Desvios e decisões conservadoras

- A: brasão não corrigido, conforme autorização; comparador usa interseção das áreas raster visíveis e protege interface em primeiro plano. Diferenças somente de borda fora dessas áreas.
- B: rótulo "N novos" de Boatos usa registros com status Rumor; não existe marca individual de leitura no modelo atual. Nenhum estado/coluna inventado.
- B: personagem ativo = primeiro do jogador, comportamento inicial já usado pela ficha. Contratos abertos = futuros, na faixa do personagem, com vaga e sem reserva ativa do próprio jogador; não altera a regra de reserva.
- B: próxima mesa futura com reserva ativa; status obtido pela ação `state` da RPC guild_vtt existente, consulta enquanto o salão está aberto (30 s). Mestre é consultado em profiles conforme as permissões existentes; se não visível, rótulo "Mestre da Guilda". O mock contém Mestre Eridan. Nada criado em banco.
- B: login segue fluxo existente; o link de contato abre a orientação de recuperação existente, não inventa e-mail ou automatização.
- B: telas internas mantêm conteúdo, componentes e tema editorial do miolo. Só os títulos, fundo, contraste, fonte e microtextos necessários foram ajustados; VTT preserva inclusive tipografia antiga. No mobile, lista do salão naturalmente continua abaixo da dobra, rolável.
- B: navegação contextual (ficha/contrato, filtros, abas de conteúdo) permanece por ser funcional; nenhum menu global legado visível. Botão de saída do VTT leva ao contrato também em modo mestre, conforme B7.
- Na repetição paralela, o teste de cache leu o contador antes de Personagens completar as requisições; a espera passou a confirmar a URL, a tela e as duas consultas de destino antes da contagem. Reexecução isolada passou. Nenhuma mudança no cache do app.
- Fonte e cores prescritas utilizadas: contraste calculado sobre #140F0B: texto 15,40:1, texto secundário 11,71:1, muted 8,21:1, latão-hi 10,76:1; badge 5,13:1 e texto sobre latão 7,69:1. Inspeção automatizada local de texto com fundo sólido novo nas dez telas internas não encontrou contraste <4,5:1; auditoria de textos visíveis no desktop não encontrou fonte <13 px. Não se trata de auditoria WCAG integral dos componentes antigos.

## 5. Testes, mock e pendências

### Etapa A mascarada
Capturas originais não substituídas. Metadados de regiões raster obtidos em ambos os códigos, com SHOTS_MASKS_ONLY=1. Comparação RGB fora da área comum mascarada; denominador = quantidade de pixels não mascarados. `python scripts/compare-shots.py` passou, com limite estrito inferior a 0,05%.

| Par não idêntico | Diferentes fora da máscara / analisados | Diferença | Decisão |
| --- | ---: | ---: | --- |
| 1440×900/biblioteca | 24 / 1.283.274 | 0,001870% | Borda, aceita |
| 1440×900/cronicas | 31 / 1.251.724 | 0,002477% | Borda, aceita |
| 1440×900/personagem | 0 / 1.290.330 | 0,000000% | 1.475 pixels do brasão mascarados |
| 390×844/mestres | 8 / 325.056 | 0,002461% | Borda, aceita |

**30/30 aprovados; 27 idênticos fora da máscara, 3 com diferença de borda. Maior diferença 0,002477%.** Quatro mapas em shots/a-diff, pixels fora da máscara em magenta e rasterizados em azul.

### VTT — repetição da lista de regressão após B (npm run check:stage-a)
| Ação no modo mock | Resultado |
| --- | --- |
| Entrar pela reserva confirmada | OK: Reservadas → Entrar na mesa → /mesa/mock-mission-1 |
| Mover próprio token | OK: Aldric Vale na casa 5,5 |
| Régua | OK: casas 1,1 a 4,4 mostram 4,5 m |
| Zoom | OK: 125% |
| Dado com modificador | OK: 1d20 + 3 |
| Vantagem e desvantagem | OK: ambas registradas |
| Chat | OK: texto enviado e exibido |
| Dano / cura | OK: 18 → 15 → 18 PV |
| Abrir ficha completa | OK: diálogo de Aldric Vale |
| Marcar condição | OK: Caído ativo (aria-pressed=true) |
| Foco e saída | OK: nenhum cabeçalho global; saída para /contratos/mock-mission-1 |

Além disso, 15 URLs diretas/F5, cargo, voltar e cache sem nova consulta passaram. 16 unitários passaram e TypeScript/Vite concluídos; fixture ausente em dist por grep. `npm run check:stage-b`: senha visível/oculta, Caps Lock, manter conectado, recuperação/contato, carregando, erro/sucesso, MFA correto/incorreto/perdido, perfil inválido/retry/sair, senha e MFA no diálogo de segurança (configuração e cancelamento), outras sessões, cargo e logout; links/dados ao vivo do salão, próxima mesa aberta/fechada/ausente e estado sem personagem; menus desktop/mobile; todas as três geometrias sem sobreposição. A verificação de persistência de sessão também permanece nos testes unitários do adaptador original.

### O que mudou no mock
- Mantidos os dados originais de VTT (reserva, tokens, PV, rolagens, chat, condição).
- Perfil fictício Mestre Eridan disponível em profiles para testar o painel.
- Cenários adicionais `?mock=mfa`, `?mock=invalid_profile`, `?mock=closed` e `?mock=empty`; credencial inválida simulada, atraso curto para estados de carregamento, MFA aceita exclusivamente o código de teste 123456.
- Respostas de exemplo para alteração de senha, início/cancelamento/validação de MFA e saída de outras sessões. Sem QR real: enrolamento usa chave de teste explícita, não simula TOTP real.
- Nenhuma das mudanças entra na produção; todas isoladas pelo mesmo guard DEV.

### Pendências / fora do escopo
- Rodada 2: redesenho completo do miolo das telas internas; eventual divisão de bundle.
- Testes em conta real, permissões RLS/RPC reais, simultaneidade multiusuário e renderização em navegadores/dispositivos reais não realizados. O resultado é local, em Chromium/Playwright com fixture. Nenhuma operação em ambiente de produção foi necessária.
- Nenhuma migração, mudança de RPC, serviço, infraestrutura ou deploy; main permaneceu na base. Rewrite SPA já autorizado na A, headers de segurança intactos.

## 6. Capturas e evidências

- A antes/depois: `shots/a-antes/{1440x900,390x844}/` e `shots/a-depois/{1440x900,390x844}/` (30 pares).
- Mapas A: `shots/a-diff/1440x900/{biblioteca,cronicas,personagem}.png` e `shots/a-diff/390x844/mestres.png`; `shots/a-diff/report.json`.
- B: `shots/b/{1440x900,390x844}/{login,salao,contratos}.png` (mais as outras rotas); `shots/b/1280x800/salao.png` e `shots/b/1920x1080/salao.png`.
- Salão: `shots/b/{1280x800,1440x900,1920x1080}/salao-layout.json` registra retângulos dos dois painéis, seis pontos, interseções e itens fora da área. Todos os arrays overlaps/outside vazios: 0 pontos cobertos e 0 fora da área nos três tamanhos.
- 32 capturas B produzidas com npm run shots; horário de mock fixo, resolução exata, fontes carregadas e animação reduzida. A pasta shots não é versionada, conforme especificado. ZIP contém as imagens e logs das verificações.

