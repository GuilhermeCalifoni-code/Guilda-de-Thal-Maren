# Lanterna — Rodada 4: Conta e papéis

Base: `main @ 0dd5bb0` (rodapé V0.12.0).
Branch: `redesign/rodada-4`. [PR #3](https://github.com/GuilhermeCalifoni-code/Guilda-de-Thal-Maren/pull/3), em rascunho, sem merge.

## Etapa A — banco (relatório histórico da entrega antes da aplicação)

### Arquivos

- [SQL completo da única migração](../supabase/migrations/20261221213550_guild_rodada4_conta_papeis.sql), commit `e1e29c5`.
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

Consulta somente leitura **anterior à aplicação**: tabela nova ainda ausente; reservas ativas de mestre em próprio contrato = **0**; entradas de fila próprias em espera = **0**.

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

### Aplicação e sincronização do histórico

Em 21/12/2026, o responsável informou a aplicação em produção e a versão registrada pelo Supabase: `20261221213550`. Com essa autorização, o commit `e3759bf` renomeia o arquivo para `20261221213550_guild_rodada4_conta_papeis.sql` sem alterar seu conteúdo (blob Git `17ad77f9c2c87267e4523fcce6a0a03b8a974211`). Não foi executada nova operação SQL.

## Etapa B — telas

### Entregas

- **B1 — Perfil:** /perfil para todos os cargos; identidade, segurança com os fluxos existentes de senha/MFA/sessões, assinatura real e modos para staff. Nome editável com trim, 1–80 caracteres, atualização direta da própria coluna display_name e cabeçalho atualizado sem reload. E-mail da sessão somente leitura. Dados da conta e métricas consultados do sistema. Layout responsivo com assinatura acima da identidade no celular. Planos e preços definidos em uma constante; créditos do ciclo derivados da carteira. Staff tem Plano Lendário, selo Cortesia da Guilda, créditos ilimitados, sem preço nem situação de pagamento, inclusive sem carteira ou com linha past_due.
- **B2 — Modos:** troca por teclado/botões no cabeçalho, menu da conta e perfil; persistência por UID com try/catch. Rota de staff ativa modo mestre, rota de jogador ativa modo jogador; rotas neutras preservam o modo. Mesa não interfere no modo e não recebe cabeçalho; a saída retorna ao contrato. A navegação mostra somente os destinos permitidos pelo cargo e modo. Faixa de 3 px com token --ln-mode-master e anúncio pelo ToastRegion.
- **B3 — Contratos:** estados puros own/inactive com testes. Contrato próprio tem selo, ação desabilitada, legenda e link de gestão; não mostra fila. Para jogadores sem assinatura ativa, novas reservas/fila ficam bloqueadas e as reservas existentes preservam cancelamento e entrada na mesa. Aviso no topo de Salão, Contratos e Perfil. Staff nunca recebe aviso nem estado inactive, independentemente da linha da assinatura; reserva de terceiros usa os créditos ilimitados de cortesia.
- **B4 — Nomes:** Salão e Contratos usam a consulta compartilhada guild_master_names, com fallback Mestre da Guilda e invalidação ao editar nome/criar contrato. Nenhuma nova RPC ou consulta privilegiada de perfis.
- **B5 — Acabamento:** mapeamento de todos os sete tipos de mensagem, fallback sem link, resultado Interrompida neutro com linha própria nas Crônicas, e as 10 compras recentes do personagem (data, item e preço) pela consulta existente com filtro por personagem.
- **Mock:** amplia os cenários de A5 para os sete avisos + desconhecido, 12 compras de um personagem e uma de outro, crônica interrompida, e simula o UPDATE autorizado exclusivamente do próprio display_name.

### Verificação final

| Verificação | Resultado |
|---|---|
| npm run build | **99/99 testes**, TypeScript e Vite aprovados; React Router de produção confirmado |
| scripts/check-round-4-b.mjs | Aprovado: teclado, persistência, nome, papel, cortesia (GM/ADM/Super ADM), bloqueios, avisos, compras, crônica e capturas |
| scripts/check-stage-a.mjs | Aprovado: rotas/F5, guardas de cargo, histórico/cache, VTT |
| scripts/check-stage-b.mjs | Aprovado: login, recuperação, MFA, segurança, cabeçalho por cargo, Salão e mobile |
| scripts/check-round-2.mjs | **18/18** rotas/estados a 360, 390 e 430 px, 0 elementos fora do viewport |
| scripts/check-round-4-b.mjs — largura | **10/10** estados a 360, 390 e 1440 px, sem rolagem horizontal da página |
| scripts/check-stage-b.mjs — Salão | Sem sobreposição em 1280×800, 1440×900 e 1920×1080 |
| usePortalFeature.tsx | 237 linhas (inalterado); teste de congelamento aprovado |
| src/vtt.css | Blob inalterado: 0227762f3978127516e0c99115354c45e8503dc9 |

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

Os checks de guardas de cargo passaram após isolar os cenários em contextos de navegador novos; uma tentativa anterior apresentou timeout intermitente de navegação do mock. A expectativa de redirecionamento e as asserções foram mantidas. O teste de segurança anterior foi adaptado da folha sobreposta para a nova seção de perfil. A lista de verificações legadas do VTT foi preservada.

### Capturas e evidências

Diretório local `shots/rodada-4-b/` (gerado por `node scripts/check-round-4-b.mjs`, fixture sem dados reais). Cada uma das oito vistas tem versões de 390 e 1440 px (16 imagens). Perfis e Mensagens são capturas de página completa; as demais são de viewport de 390×844 e 1440×900.

| Captura | Arquivos (sufixos -390.png e -1440.png) |
|---|---|
| Perfil jogador | perfil-r4_player |
| Perfil mestre, cortesia | perfil-r4_gm |
| Perfil mestre com registro past_due, mesma cortesia | perfil-r4_gm_past_due |
| Perfil jogadora em atraso | perfil-r4_past_due |
| Cabeçalho jogador | cabecalho-jogador |
| Cabeçalho mestre, menu aberto | cabecalho-mestre |
| Contrato próprio | contrato-proprio |
| Mensagens, sete tipos e desconhecido | mensagens |

O ZIP de evidências acompanha a entrega, com capturas e logs de verificação. A reprodução é local com VITE_MOCK=1. O preview da branch está vinculado no PR #3 e o URL exato da implantação é entregue no relatório da conversa após confirmação pela Vercel.

### Desvios e limites

- Se a assinatura do jogador não tiver linha, a interface usa o rótulo genérico "Assinatura inativa" em vez de inventar cancelamento ou atraso. Os créditos apresentados vêm do saldo real, não somente do nome do plano.
- A capa neutra de Contratos da Rodada 2 continua: não foi incluído upload ou sprite de capa. A opção Outros dispositivos foi mantida dentro de Segurança, recolhível para evitar ocupar toda a tela no celular.
- Nas verificações de largura, áreas de scroll internas previstas (abas, filtros, mapa do VTT e tabela de acessos) continuam funcionando sem rolagem horizontal da página. O Salão desktop mantém a arte decorativa recortada existente.
- Pagamento Asaas, troca de plano, histórico e administração de assinaturas ficaram fora por especificação; nenhuma ação financeira foi implementada. Não foi apresentado tempo desde troca de senha, pois o dado não existe.
- A verificação de navegador usa dados mock e não realiza alterações em contas reais; o script de integração SQL da Etapa A permanece entregue, não executado neste ambiente. O preview usa o backend de produção existente.
- Sem dependências, infraestrutura, serviço, RPC ou mudança adicional de banco. O VTT e o rodapé V0.12.0 permanecem intactos. O build conserva os avisos existentes de tamanho de chunk e diretivas React Query. Não foi feito merge nem deploy de produção.

**Pausa obrigatória:** fim da Etapa B, aguardando revisão. PR #3 em rascunho.

### Fechamento após aprovação da Etapa B

- Jogador com assinatura `past_due` ou `canceled`: "Créditos bloqueados até regularizar a assinatura". Os losangos têm contorno `--ln-line-strong` e nenhum preenchimento. A cortesia de staff continua com créditos ilimitados.
- Rodapé atualizado para V0.13.0; a asserção histórica da Rodada 3 foi atualizada para a nova versão.
- Verificação: build 99/99, check da Rodada 4 B (11 estados em cada uma das larguras 360, 390 e 1440 px, incluindo contorno/preenchimento dos losangos, créditos ativos e cortesia), Rodada 3 D, Etapa A e Rodada 2 (18/18 em cada largura 360, 390 e 430 px, 11/11 itens VTT no conjunto dos checks) aprovados.
- O PR está autorizado a sair de rascunho, sem merge. Nenhuma alteração de banco, dependência ou VTT.
