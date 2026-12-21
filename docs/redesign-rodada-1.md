# Rodada 1 — relatório de verificação da Etapa A
Branch exclusiva: `redesign/rodada-1`. Base: V0.11, `ed6f377b9388f2b57155b707080c6bdaf5000ee4`.
A Etapa B (Lanterna) permanece não iniciada: a revisão do critério de capturas autorizou tolerância de menos de 0,05% dos pixels **por par**, exclusivamente em bordas/serrilhado ou imagens rasterizadas. Um par ultrapassou o limite; a instrução é interromper e reportar.

## Etapa A
- Mock de desenvolvimento isolado por DEV + VITE_MOCK=1. Cenários login, player, gm; admin e super_admin adicionais para verificar as rotas protegidas. Dados fictícios, nenhuma chamada ao Supabase real no mock.
- Prettier aplicado a src em commit exclusivo, sem mudança de lógica.
- GuildPortal removido, telas divididas em features; funções/componentes/formatadores e regras extraídos; BrowserRouter e rewrite.
- 14 hooks de recursos com staleTime de 30 s, consultas habilitadas por tela/cargo e invalidação específica por ação.
- 15 testes unitários aprovados, TypeScript e Vite concluídos. Também verificado build com URL/chave fictícias e VITE_MOCK=1 em produção, sem marcadores de fixture.
- 15 URLs direct/F5 testadas, inclusive o verbete adicional; guardas por cargo, voltar, seleção e cache testados.
- VTT: reserva confirmada, movimentação, régua (4,5 m), zoom 125%, modificador +3, vantagem/desvantagem, chat, dano e cura 18→15→18, ficha completa e condição Caído aprovados.
- 30 pares de capturas: 26 idênticos, 3 aceitos após inspeção de bordas, 1 rejeitado pelo limite individual (Personagem, 1440×900: 0,113812%). O critério revisado não foi cumprido.
- Banco, migrations, funções, contratos RPC e headers inalterados; sem alteração de infraestrutura e sem deploy em produção.

## Capturas
`npm run shots` inicia o Vite em modo mock e gera a referência, usando o menu na versão anterior à roteirização.
`SHOTS_STAGE=a-depois npm run shots` usa as URLs diretas. Ambas em 1440×900 e 390×844, relógio fixo, sem animações, posição de rolagem normalizada.
A referência foi repetida com o código visual anterior à refatoração (commit de formatação), com o mesmo procedimento e dados de exemplo.
- `shots/a-antes/1440x900/`, `shots/a-antes/390x844/`
- `shots/a-depois/1440x900/`, `shots/a-depois/390x844/`
- A pasta shots é ignorada pelo Git, conforme solicitado.
- B não iniciada; não existe pasta de capturas B.
- `python scripts/compare-shots.py` compara os pares em RGB, gera mapas em `shots/a-diff/` e falha para qualquer par com diferença >= 0,05%. A classe do artefato exige inspeção visual; o mapa evidencia cada pixel diferente em magenta e a área em amarelo. A execução produziu quatro imagens e `shots/a-diff/report.json`.

### Diferenças da execução final — critério atualizado
| Captura | Pixels distintos / total | Diferença | Região observada / decisão |
| --- | ---: | ---: | --- |
| 1440×900/biblioteca | 24 / 1.296.000 | 0,001852% | Borda de painéis, máximo 2 níveis RGB — aceita |
| 1440×900/cronicas | 31 / 1.296.000 | 0,002392% | Borda de painéis, máximo 2 níveis RGB — aceita |
| 1440×900/personagem | 1.475 / 1.296.000 | **0,113812%** | Apenas brasão rasterizado (82×59 px); **rejeitada por percentual** |
| 390×844/mestres | 8 / 329.160 | 0,002430% | Borda de campo, máximo 1 nível RGB — aceita |

Mapas revisados: `shots/a-diff/1440x900/biblioteca.png`, `shots/a-diff/1440x900/cronicas.png`, `shots/a-diff/1440x900/personagem.png`, `shots/a-diff/390x844/mestres.png`. Não foram identificadas diferenças de layout ou conteúdo textual nos mapas. O brasão é imagem rasterizada, mas o limite ainda se aplica (em 1440×900, 648 pixels equivalem a 0,05%; a regra exige menos que 648). A taxa agregada de 0,006309% não substitui a taxa por par.

Ajuste 1 executado e registrado; ajuste 2 (React Router de produção), ajuste 3 (restrição de estado) e Etapa B não iniciados devido ao bloqueio explícito da revisão.

## Bundle
Com ambiente de produção configurado com URL e chave fictícias (não são credenciais reais), mesmo modo em ambos os builds: JS 476,42 → 547,60 kB (gzip 136,75 → 160,30 kB); CSS 168,73 → 168,73 kB (gzip 36,54 → 36,54 kB).
Sem variáveis do Supabase: original V0.11 299,78 kB JS / 168,67 kB CSS; refatorado 370,30 / 168,73 kB. Esse segundo cenário não representa a publicação normal.
O build de produção com cliente Supabase incluído alerta que o chunk acima de 500 kB poderia ser dividido, mas conclui com sucesso. Nenhuma mudança de infraestrutura foi necessária.

## Pendências e decisões
- Etapa B inteira não iniciada.
- A captura Personagem 1440×900 superou a tolerância revisada. Não houve nova captura seletiva nem alteração de layout para contornar o critério.
- A correção do bundle de produção do React Router e a formalização do limite de `usePortalFeature.tsx` permanecem pendentes.
- O mock reproduz os fluxos VTT e alguns fluxos de reserva/notificação; as operações administrativas e outras mutações não exercitadas são respostas de exemplo, não uma simulação integral das regras de servidor.
- O teste de fluxo da mesa é local (mock), não valida RLS, RPC real nem multiusuário real; não foi feita alteração no banco.
- A seleção de verbete usa /biblioteca/:id; a rota de mesa em modo mestre preserva o parâmetro ?modo=gm, sujeito à guarda de cargo e à autorização existente no servidor.
- Os arquivos de capturas ficam no arquivo ZIP fornecido separadamente.
