# Lanterna — Rodada 4: Conta e papéis

Base: `main @ 0dd5bb0` (rodapé V0.12.0).
Branch: `redesign/rodada-4`. [PR #3](https://github.com/GuilhermeCalifoni-code/Guilda-de-Thal-Maren/pull/3), em rascunho, sem merge.

## Etapa A — banco (entregue para revisão, NÃO aplicada)

### Arquivos

- [SQL completo da única migração](../supabase/migrations/20261221185832_guild_rodada4_conta_papeis.sql), commit `e1e29c5`.
- [Script de integração SQL](../supabase/tests/rodada-4.sql).
- [Testes automatizados do mock](../tests/round-4-mock.test.mjs).
- [Fixture existente atualizado](../src/dev/mockSupabase.ts).

### Compatibilidade e segurança

O repositório contém as quatro migrações anteriores de VTT, mas não as definições de criação das tabelas e RPCs principais da produção. Foram consultadas **somente metainformações do catálogo** PostgreSQL (colunas, restrições, políticas, triggers, assinaturas, privilégios e corpos das funções) por meio de SELECTs no projeto Supabase existente. O SQL novo usa as definições vigentes de `private.guild_action(a text,b jsonb)`, `private.guild_extra(a text,b jsonb)` e `private.create_profile()` como base. A primeira entrega apenas acrescentou regras; a revisão autorizada altera também o bloco de débito da reserva para a cortesia por cargo. As demais regras originais são preservadas. A comparação é estática, não execução da migração.

- **A1:** reserva, fila, revisão própria e recompensa própria recusadas com os textos exatos; as regras de autorização anteriores permanecem. Own tem prioridade sobre vaga/lotação na reserva/fila. Recompensa própria verifica reservas ainda `reserved` antes de atualizar personagens ou registrar relatório.
- **A2:** tabela com as sete colunas solicitadas, PK/FK cascade, checks de plano e status, backfill ativo: staff recebe plano Lendário e provider staff; jogador fica sem plano e sem provider. Linhas em conflito não são modificadas. Provisionamento administrativo usa o trigger original, acrescentando a assinatura. RLS semelhante à de créditos: leitura da própria conta autenticada/autorizada e de todas para ADM/Super ADM; privilégio de escrita revogado inclusive para esses cargos quando acessam diretamente a tabela. A ação `subscription_set` usa as mesmas verificações de cargo existentes, valida pelo schema, faz upsert e inclui evento com o perfil alvo. Provider e referência não são modificados pelo upsert. Para jogadores, reserva e fila bloqueiam ausência de assinatura, cancelada ou atrasada; lock compartilhado da linha ativa evita atualização concorrente. Para os cargos GM/ADM/Super ADM, a cortesia independe da linha da assinatura e do saldo: sem débito, spent=false na reserva e nenhuma exigência de linha em créditos. O cancelamento original, condicionado a spent, não devolve crédito de cortesia. Cancelamento, consultas e VTT não foram alterados.
- **A3:** `private.guild_master_names()` exige `private.guild_role() is not null`, é security definer e tem search_path vazio; só retorna UUID e nome de perfis que aparecem como gm_id de algum contrato. Wrapper SQL público security invoker, sem outra lógica. Revokes/grants explícitos para ambas as novas funções. O ACL restrito do trigger e as assinaturas, ACLs e wrappers das RPCs antigas são preservados.
- **A4:** script SQL em transação com rollback; cria usuários administrativos de teste via trigger real, verifica os nove casos e complementa com provisionamento, backfill, ausência/cancelamento da assinatura para jogadores, staff sem linha de créditos, staff past_due, saldo preservado, cancelamento e fila de cortesia, RLS/privilégios, Super ADM, auditoria, consulta sem perfil autorizado e ausência de efeitos colaterais nas recusas. Testes exigem banco local/de teste com schema base integral e a nova migração aplicada.
- **A5:** `?mock=r4_gm` com mestre, um contrato próprio e dois personagens; `?mock=r4_past_due` com Mira Solano, plano Explorador, assinatura em atraso e uma reserva antiga cancelável. Os fixtures também cobrem mestre sem créditos (r4_gm_no_credits), mestre com assinatura atrasada (r4_gm_past_due), jogador com assinatura cancelada ou sem linha, e um caso deliberado de recompensa própria histórica (`r4_canceled`, `r4_missing_subscription`, `r4_gm_reward`). O mock simula as regras, permissões de leitura/escrita, consulta de nomes e provisionamento; não há credenciais nem dados reais.

A migração é aditiva e compatível com as chamadas da V0.12.0; a transação é controlada pelo executor (sem BEGIN/COMMIT externos no arquivo). Nenhuma migração antiga foi editada, nenhum nome/parâmetro de RPC foi renomeado, nem foram removidos tabelas, colunas ou ações existentes. A versão atual do front não consulta a nova tabela; depois da aplicação, a recusa intencional de reservas/fila e revisão/recompensa próprias passa a valer imediatamente também no front atual. Contas antigas são habilitadas por padrão; o cargo no momento da ação, e não o plano registrado, determina a cortesia.

### Resultado da verificação

**Não executado: `supabase/tests/rodada-4.sql`.** Não há Supabase CLI, Docker nem PostgreSQL local disponíveis neste ambiente, e o histórico de migrações versionado não recria sozinho o schema base. Conforme autorizado no prompt, entregamos o script para execução posterior em ambiente local/de teste com o schema integral; não foi feita execução temporária ou escrita em produção. A avaliação da migração é revisão estática e confirmação por leitura da estrutura de produção.

Consulta somente leitura: tabela nova ainda ausente; reservas ativas de mestre em próprio contrato = **0**; entradas de fila próprias em espera = **0**.

| Check | Resultado |
|---|---|
| Testes de mock da Etapa A e revisão de cortesia | 14/14 aprovados |
| `npm run build` (fixture de chave/URL) | 91/91 testes; TypeScript/Vite aprovados; React Router de produção confirmado |
| `scripts/check-stage-a.mjs` | Aprovado |
| `scripts/check-stage-b.mjs` | Aprovado |
| `scripts/check-round-2.mjs` | Aprovado, 18/18 estados a 360, 390 e 430 px |
| `scripts/check-round-3-b.mjs` | Aprovado, 48 verificações responsivas e fluxos da Rodada 3 |
| `scripts/check-round-3-d.mjs` | Aprovado, teclado e movimento reduzido |
| `usePortalFeature.tsx` | 237 linhas, teste de congelamento aprovado |
| VTT | 11/11 checks aprovados |

Na revisão de cortesia, os checks de navegador de Etapa A e Rodada 2 foram repetidos sequencialmente. A primeira tentativa em paralelo apresentou timeouts intermitentes de navegação; ambos passaram na repetição, incluindo todos os itens VTT e a verificação de largura. Os demais checks da tabela foram executados na entrega inicial da Etapa A.

Checklist VTT repetido:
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

`src/vtt.css` mantém o Git blob `0227762f3978127516e0c99115354c45e8503dc9`. Não houve alteração no VTT, rota, CSS, tela, serviço, dependência, versão do rodapé ou infraestrutura. Apenas SQL, fixture, testes e relatório. Avisos de tamanho de chunk e diretivas React Query preexistentes permanecem.

### Revisão da Etapa A (antes de aplicar)

- Mesma migração, ainda não aplicada: removidos os delimitadores externos de transação. O script de integração conserva BEGIN/ROLLBACK.
- Lendário de cortesia para os três cargos de staff, provisionamento e backfill com `status='active'`, `provider='staff'`, `plan='lendario'`. Jogador permanece ativo sem plano.
- Caso 3 verifica `spent=false` e saldo 4 intacto. Novos casos exercitam mestre sem créditos e mestre com assinatura `past_due`, fila de outro mestre e cancelamento sem reembolso; também ADM/Super ADM sem créditos e débito normal de jogador ativo. A1 permanece íntegra.
- A cortesia não depende do plano/status existentes; o upsert administrativo continua preservando provider e referência, e não concede cortesia a jogadores por si só.

### Próxima etapa

**Pausa obrigatória.** Revisar e aplicar a migração independentemente. A Etapa B (perfil, modo, nomes e avisos no front, demais correções) não foi iniciada; só começar depois de confirmação explícita da aplicação e autorização do responsável. Não fazer merge.

Para a Etapa B, quando liberada: perfil staff exibe Plano Lendário, selo Cortesia da Guilda e Créditos ilimitados, sem preço nem situação de pagamento. Aviso de assinatura inativa e estado inactive de contrato jamais aparecem para staff. Incluir captura do perfil de mestre com o plano de cortesia.
