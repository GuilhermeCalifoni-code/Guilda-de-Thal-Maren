# Rodada 1 — relatório de verificação da Etapa A
Branch exclusiva: `redesign/rodada-1`. Base: V0.11, `ed6f377b9388f2b57155b707080c6bdaf5000ee4`.
Revisão autorizada: áreas rasterizadas são excluídas da comparação; a tolerância de 0,05% incide apenas sobre os pixels restantes de cada par. A Etapa A foi aprovada no critério revisado.

## Etapa A
- Mock de desenvolvimento isolado por DEV + VITE_MOCK=1. Cenários login, player, gm; admin e super_admin adicionais para verificar as rotas protegidas. Dados fictícios, nenhuma chamada ao Supabase real no mock.
- Prettier aplicado a src em commit exclusivo, sem mudança de lógica.
- GuildPortal removido, telas divididas em features; funções/componentes/formatadores e regras extraídos; BrowserRouter e rewrite.
- 14 hooks de recursos com staleTime de 30 s, consultas habilitadas por tela/cargo e invalidação específica por ação.
- 15 testes unitários aprovados, TypeScript e Vite concluídos. Também verificado build com URL/chave fictícias e VITE_MOCK=1 em produção, sem marcadores de fixture.
- 15 URLs direct/F5 testadas, inclusive o verbete adicional; guardas por cargo, voltar, seleção e cache testados.
- VTT: reserva confirmada, movimentação, régua (4,5 m), zoom 125%, modificador +3, vantagem/desvantagem, chat, dano e cura 18→15→18, ficha completa e condição Caído aprovados.
- 30 pares de capturas aprovados com máscara raster: 27 idênticos fora da máscara, 3 com diferenças mínimas nas bordas; maior taxa 0,002477%.
- Banco, migrations, funções, contratos RPC e headers inalterados; sem alteração de infraestrutura e sem deploy em produção.

## Capturas
`npm run shots` inicia o Vite em modo mock e gera a referência, usando o menu na versão anterior à roteirização.
`SHOTS_STAGE=a-depois npm run shots` usa as URLs diretas. Ambas em 1440×900 e 390×844, relógio fixo, sem animações, posição de rolagem normalizada.
A referência foi repetida com o código visual anterior à refatoração (commit de formatação), com o mesmo procedimento e dados de exemplo.
- `shots/a-antes/1440x900/`, `shots/a-antes/390x844/`
- `shots/a-depois/1440x900/`, `shots/a-depois/390x844/`
- A pasta shots é ignorada pelo Git, conforme solicitado.
- B não iniciada; não existe pasta de capturas B.
- `python scripts/compare-shots.py` compara os pares em RGB, gera mapas em `shots/a-diff/` e falha para qualquer par com diferença >= 0,05% fora da máscara. A classe do artefato exige inspeção visual; o mapa evidencia cada pixel diferente em magenta e a área em amarelo. A execução produziu quatro mapas e `shots/a-diff/report.json`.

### Comparação mascarada (revisão autorizada)
As capturas originais não foram substituídas. A geometria visível das imagens rasterizadas foi coletada nos dois códigos da Etapa A, usando `SHOTS_MASKS_ONLY=1 npm run shots`, e intersectada. As áreas de interface em primeiro plano são protegidas; a máscara exclui apenas os pixels de imagem comuns. Os metadados ficam em `*.rasters.json`. O denominador é o total de pixels não mascarados de cada par. Os mapas destacam pixels não mascarados em magenta e diferenças rasterizadas em azul.

| Captura | Pixels diferentes fora da máscara / pixels analisados | Diferença | Decisão |
| --- | ---: | ---: | --- |
| 1440×900/biblioteca | 24 / 1.283.274 | 0,001870% | Borda, aceita |
| 1440×900/cronicas | 31 / 1.251.724 | 0,002477% | Borda, aceita |
| 1440×900/personagem | 0 / 1.290.330 | 0,000000% | 1.475 pixels de brasão mascarados |
| 390×844/mestres | 8 / 325.056 | 0,002461% | Borda, aceita |

27 pares sem diferença fora da máscara; 3 pares dentro da tolerância após inspeção. **30/30 aprovados.** Mapas: `shots/a-diff/1440x900/biblioteca.png`, `shots/a-diff/1440x900/cronicas.png`, `shots/a-diff/1440x900/personagem.png` e `shots/a-diff/390x844/mestres.png`. Relatório de máquina: `shots/a-diff/report.json`.

## Bundle
Com ambiente de produção configurado com URL e chave fictícias (não são credenciais reais), mesmo modo em ambos os builds: JS 476,42 → 547,60 kB (gzip 136,75 → 160,30 kB); CSS 168,73 → 168,73 kB (gzip 36,54 → 36,54 kB).
Sem variáveis do Supabase: original V0.11 299,78 kB JS / 168,67 kB CSS; refatorado 370,30 / 168,73 kB. Esse segundo cenário não representa a publicação normal.
O build de produção com cliente Supabase incluído alerta que o chunk acima de 500 kB poderia ser dividido, mas conclui com sucesso. Nenhuma mudança de infraestrutura foi necessária.

## Pendências e decisões
- Etapa B inteira não iniciada.
- O brasão não foi corrigido, conforme instrução; sua diferença foi excluída pela máscara rasterizada.
- A correção do bundle de produção do React Router e a formalização do limite de `usePortalFeature.tsx` permanecem pendentes.
- O mock reproduz os fluxos VTT e alguns fluxos de reserva/notificação; as operações administrativas e outras mutações não exercitadas são respostas de exemplo, não uma simulação integral das regras de servidor.
- O teste de fluxo da mesa é local (mock), não valida RLS, RPC real nem multiusuário real; não foi feita alteração no banco.
- A seleção de verbete usa /biblioteca/:id; a rota de mesa em modo mestre preserva o parâmetro ?modo=gm, sujeito à guarda de cargo e à autorização existente no servidor.
- Os arquivos de capturas ficam no arquivo ZIP fornecido separadamente.

### Ajuste 2 — React Router no build
A resolução original do pacote 7.9.6 aponta para `dist/development` inclusive em produção. `vite.config.ts` direciona a importação à entrada ESM `dist/production/index.mjs` somente no build de produção; o plugin verifica e falha se algum módulo do Router vier de development. Build passou: JS **547,60 → 546,30 kB**, gzip **160,30 → 159,80 kB**; CSS 168,73 kB. O aviso de módulo development desapareceu. A frase de diagnóstico de navigate ainda existe no código oficial de produção do pacote; não é prova de uso de development, nem foi removida por patch de dependência.

### Ajuste 3 — congelamento do hook
`usePortalFeature.tsx` permanece byte a byte igual a A (310 linhas, 8.372 bytes). O teste `tests/portal-feature-freeze.test.mjs` verifica SHA-256; nenhum estado da Lanterna poderá entrar no hook. Casca em `src/app/shell/`, salão em `src/features/home/`, login em `src/features/auth/`.
