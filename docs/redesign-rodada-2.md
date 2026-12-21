# Lanterna — relatório da Rodada 2

**Data:** 21/12/2026 · **Escopo:** Contratos e Personagens · **Branch:** `redesign/rodada-2`

## 1. Escopo e critérios

A `main` ainda estava em `ed6f377`; a Rodada 1, concluída em `5fe6b34e1661aa32e7739c7e55ab869c317b0090`. A branch foi criada a partir dessa revisão. Não houve merge, deploy nem alteração da main.

| Critério | Resultado |
| --- | --- |
| 1.1 Plurais | grep sem ocorrências nos TSX de src; zero explícito nos contadores modificados. |
| 1.2 Componentes | Button, Chips, StatusBadge, Card, StatTile, Tabs, Notice, StickyActionBar, EmptyState e confirmação em src/components/ui; tokens Lanterna. |
| 1.3 Hook legado | Contratos e Personagens independentes; congelamento atualizado para 237 linhas / 6.085 bytes. |
| 2.1–2.4 Contratos | Personagem ativo persistido por usuário e compartilhado com Mercado; chips, busca e filtros; painel 440 px e cartões em duas colunas; mobile com rota e ação fixa. |
| 2.5 Ações | Função pura com relógio recebido por parâmetro; estados, créditos, janela de 48 h, relatórios, cancelamento, confirmações e VTT. |
| 3.1–3.3 Personagens | Rotas de leitura/edição, lista, criação existente, tiles, proficiências, progressão e seis atributos, abas, formulário e bloqueio de saída. |
| 3.4 Compatibilidade | As 20 chaves textuais são enviadas; preservação de campos não editados, validação prévia, mesclagem de versão recente, reconhecimento de perícias e resistências, tratamento de falha parcial. |
| 3.5 Mobile | Layout em uma coluna, seletor, tiles de três colunas, abas roláveis sem barra visível, rodapé de edição fixo. |
| 4 Verificação | 40/40 testes unitários; suítes A, B e R2 passaram; 8 capturas nos viewports exatos e 13 detalhes individuais. |

Nenhuma dependência adicionada; nenhum arquivo em supabase/migrations ou supabase/functions modificado; nenhum contrato de RPC, infraestrutura ou serviço novo. Não foi feita alteração nos componentes do VTT.

## 2. Arquivos e commits

- `0ffe3f1`: fundação de componentes, plurais, utilitários, guarda de rascunho e CSS.
- `a3c4007`: Contratos e ligação com Mercado.
- `5c96188`: Personagens, rotas e redução do hook.
- `c6cd010`: mock, testes unitários, E2E e script de captura.
- Commit de documentação separado, este relatório.

**Novos:** `src/components/ui/{index,ActiveCharacter}.tsx`, `src/lib/{activeCharacter,contractAction,sheet,sheetDraft,draftGuard}.ts`, `src/features/characters/CharacterEditor.tsx`, `src/styles/lanterna/{ui,contracts,characters}.css`, `tests/round-2.test.mjs`, `scripts/check-round-2.mjs`, `scripts/shots-round-2.mjs`, este relatório.

**Alterados:** `src/app/{App,Layout,routes}.tsx`, `src/app/shell/Header.tsx`, `src/main.tsx`, `src/components/portal.tsx`, `src/features/{missions/MissionsScreen,characters/CharactersScreen,market/MarketScreen,master/MasterScreen,usePortalFeature}.tsx`, `src/dev/mockSupabase.ts`, `tsconfig.json`, `tests/portal-feature-freeze.test.mjs`, `scripts/check-stage-a.mjs`. Nenhum arquivo removido.

## 3. Bundle de produção

Build com URL e chave publicável fictícias (cliente Supabase incluído; sem acesso remoto).

| Momento | JS (kB) | JS gzip (kB) | CSS (kB) | CSS gzip (kB) |
| --- | ---: | ---: | ---: | ---: |
| R1 final após plurais | 545,09 | — | 186,24 | — |
| R2 | 611,69 | 182,25 | 204,24 | 42,90 |

O verificador do Vite confirmou React Router exclusivamente de `dist/production`. Permanecem avisos não bloqueantes de diretiva use client e chunk acima de 500 kB. A navegação usa o data router da dependência existente para permitir `useBlocker`; sem mudança de dependência. O bundle cresce 66,60 kB JS em relação à R1.

## 4. Desvios e decisões conservadoras

- O texto da especificação foi a referência disponível nesta execução; não havia arquivos de imagem da R2 identificáveis no anexo atual. Cenários e capturas são da implementação real no mock, não reconstruções de referência.
- **VTT:** a regra "data passou" não pode impedir reentrada se a mesa continuar aberta. O contrato nessa condição permite Entrar na mesa; e se aberto antecipadamente (mais de 48 h), o cancelamento continua a ação principal, com link contextual para a mesa. Mesa fechada após o horário: Aguardando encerramento, sem ações. A lista de testes antiga foi preservada e a reentrada foi testada. Nenhuma RPC ou componente VTT mudou.
- Mesa cheia aceita lista de espera sem crédito, como no fluxo anterior; o estado "sem créditos" se aplica a uma vaga reservável. O saldo na legenda corresponde ao saldo atual do ciclo antes de confirmar.
- Em Contratos, vagas preenchidas são avatares genéricos; a contagem vem de booked/capacity, sem inferir nomes privados. Capa neutra sem sprite; upload de capas continua fora desta rodada. Quando o nome do mestre é inacessível, usa-se Mestre da Guilda.
- Mercado mostra o personagem ativo e link para alterá-lo em Contratos, para manter um único seletor. localStorage separado por UID e fallback em memória quando o navegador impede armazenamento.
- Para preservar texto antigo, perícias e resistências não editadas ficam byte a byte como foram lidas; se a seleção muda, os nomes reconhecidos são serializados para a forma canônica, com os trechos livres no fim. Se todo texto é desconhecido, fica íntegro. Se o usuário mexer em identidade apenas, ainda se chama sheet_save completo para solicitar a revisão. Se a segunda RPC falhar, a identidade já salva é informada e o rascunho fica disponível para nova tentativa.
- A ficha é relida antes das escritas e novamente antes de sheet_save; conflito no mesmo campo aborta a gravação e mudanças simultâneas em outros campos são mescladas. Chaves desconhecidas ou caracteres além do limite bloqueiam o envio. A RPC existente não oferece comparação atômica de versão; o front reduz a janela de corrida, mas não pode garantir atomicidade entre clientes sem alteração de backend, vedada nesta rodada. Nenhum dado real foi gravado.
- Um teste de reserva/cancelamento inicialmente detectou colisão de identificadores de reservas **no mock**; corrigida com prefixo único. A primeira execução concorrente das suítes antigas teve expiração de espera em dois pontos; confirmação isolada e repetição completa sequencial passaram, sem reduzir critérios funcionais.
- A interface mantém textos acessíveis e ícones neutros; as telas internas fora do escopo só tiveram correção de plural. O seletor mobile é nativo; o valor selecionado pode ser abreviado pelo navegador em telas estreitas.

## 5. Testes e resultados

### Base / grep

```sh
grep -REn '\(s\)|\(is\)|\(ões\)' --include='*.tsx' src
# nenhuma ocorrência (exit 1 do grep = nenhum match)
wc -lc src/features/usePortalFeature.tsx
# 237 6085
```

| Hook | Linhas | Bytes |
| --- | ---: | ---: |
| Antes (R1) | 310 | 8.372 |
| Depois (R2) | 237 | 6.085 |

Teste de congelamento agora impede crescer além dos dois novos limites e verifica que ambas as telas não importam o hook.

- `npm test`: **40 aprovados, 0 falhas** (inclui plural, modificadores, proficiência, bônus, parse/serialize, conflito, personagem ativo, cada estado de getContractAction e grep).
- `VITE_SUPABASE_URL=https://fixture.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=fixture npm run build`: passou (testes, TypeScript e Vite). Sem credenciais reais.
- `npm run check:stage-a`: passou — URL/F5, guarda dos cargos, voltar/cache, todos os testes do VTT abaixo.
- `npm run check:stage-b`: passou — login, MFA, perfil, cabeçalho, salão, navegação mobile, nenhuma sobreposição de pontos nos três tamanhos.
- `node scripts/check-round-2.mjs`: passou — seletor e Mercado, busca, confirmação reserva/cancelamento, crédito, espera, encerrados, revisão solicitada, legado, dirty guard, 20 chaves, duas RPCs, falha parcial, conflito e mesclagem de PV, criação, reentrada VTT, mobile.
- `node scripts/shots-round-2.mjs`: passou — 8 capturas e 13 estados com texto esperado e verificação de overflow horizontal.

### Lista do VTT repetida (mesma suíte R1)

| Verificação | Resultado |
| --- | --- |
| Entrar a partir de reserva confirmada | PASS |
| Movimento do token | PASS |
| Régua (distância 4,5 m) | PASS |
| Zoom 125% | PASS |
| Rolagem com modificador, vantagem, desvantagem | PASS |
| Mensagem no chat | PASS |
| Dano e cura (18 → 15 → 18) | PASS |
| Abrir e fechar a ficha completa | PASS |
| Condições (Caído) | PASS |
| Foco sem cabeçalho global e saída para contrato | PASS |
| Reentrar quando sessão já começou, mesa aberta (R2 adicional) | PASS |

Todos acima são verificações de navegador com fixture de desenvolvimento; não são testes contra a base de produção.

### Textos antigos de perícias: leitura → serialização → leitura

```text
1 Original: acrobacia, ENGANACAO, FURTIVIDADE (especialista), percepcao
  Gravado: Acrobacia, Enganação, Furtividade (especialista), Percepção
2 Original: História; Atletismo; bônus de montaria +2
  Gravado: Atletismo, História, bônus de montaria +2
3 Original: arcanismo\nNatureza, investigação, visão no escuro
  Gravado: Arcanismo, Investigação, Natureza, visão no escuro
4 Original: Religião, RELIGIAO, sobrevivência (especialista), teste caseiro: +7
  Gravado: Religião, Sobrevivência (especialista), teste caseiro: +7
5 Original: Texto completamente livre: +2 com corda; regra da mesa, não esquecer!\nAnotação original.
  Gravado: Texto completamente livre: +2 com corda; regra da mesa, não esquecer!\nAnotação original.
6 Original: Percepção, Furtividade (especialista), vantagem em ruínas, +2 com corda
  Gravado: Furtividade (especialista), Percepção, vantagem em ruínas, +2 com corda
```

Todos os seis retornaram a mesma estrutura de proficiências e anotações na segunda leitura. Resistências também:

```text
FORÇA, des, Constituição → Força, Destreza, Constituição
INT, CAR; defesa mágica → Inteligência, Carisma, defesa mágica
+3 contra veneno, imunidade parcial → +3 contra veneno, imunidade parcial
sabedoria\ncarisma, Força → Força, Sabedoria, Carisma
resistência personalizada; teste D20 → resistência personalizada; teste D20
```

(`\n` representa quebra de linha real.) Teste de navegador verificou texto livre após mudança de especialização, campo não editado de resistências preservado e 20 chaves enviadas pela RPC. Falha parcial e alteração concorrente também verificadas.

### Mudanças no mock

Os cenários originais da R1 continuam disponíveis; `?mock=r2` acrescenta Serena da Névoa com revisão solicitada e texto legado, contratos cheio/com espera, reservado fora e dentro da janela, cancelado com motivo, incompatível, sessão aguardando, relatório e recompensas. `r2_no_credits`, `r2_no_character`, `r2_ongoing`, `r2_sheet_failure`, `r2_conflict` e `r2_merge` exercitam variações. As RPCs fictícias atualizam reserva, créditos, espera, ficha e identidade; chamadas capturadas somente no ambiente de desenvolvimento.

## 6. Evidência visual

Pacote de evidências separado, pois `shots/` já está ignorado no Git. As 8 capturas são do viewport real, sem redimensionamento, em `shots/rodada-2/{1440x900,390x844}/`:

- contratos-lista.png
- contrato-detalhe.png
- personagem-leitura.png
- personagem-edicao.png

`shots/rodada-2/estados/`: 13 recortes completos do painel desktop (440 px), um por estado, incluindo reentrada com mesa em andamento. `shots/rodada-2/folha-estados-contratos.png`: composição dos 13 recortes, sem alteração do conteúdo. Logs de build e testes acompanham o pacote.

## 7. Pendências

Revisão das capturas pelo responsável e validação homologatória com contas reais, sem alterar base ou infraestrutura nesta rodada. Nenhum merge realizado. A limitação de concorrência atômica da RPC existente foi registrada na seção 4. A capa permanece neutra conforme a especificação.

## 8. Correções de revisão (pré-merge)

A revisão aprovou a Rodada 2 e a reentrada na mesa enquanto o mestre a mantiver aberta. Correções feitas na mesma branch, sem merge.

- **Contratos no celular:** a grade externa agora tem trilha `minmax(0, 1fr)`, cabeçalho e listas limitados à largura disponível, campo de busca flexível e chips quebrando linha em vez de serem cortados. O erro original passava no teste de `scrollWidth` por conta do recorte da shell.
- **Especialização:** SVG sem preenchimento com contorno `--ln-line-strong` quando desligada; preenchimento `--ln-brass` quando ligada. Botão desabilitado com `title="Exige proficiência"` sem proficiência. A função pura impede ativação inválida e remove a especialização quando a proficiência é retirada. O teste confirma a serialização e a preservação de anotações legadas.
- **Acabamento:** seletor móvel em sua própria linha e botão Novo personagem abaixo. Uma única função `formatContractDate` apresenta o horário de início nos cartões, detalhe e salão, no fuso America/Sao_Paulo, no padrão `Qui, 25 dez · 18h` (minutos não nulos aparecem, por exemplo `18h30`).

### Verificações de revisão

| Viewport | Largura de cabeçalho/lista/cartões de Contratos | Right máximo desses componentes | Rotas/estados aprovados | Extrapolações de layout |
| --- | ---: | ---: | ---: | ---: |
| 360 × 844 | 328 px | 344 px | 18/18 | 0 |
| 390 × 844 | 358 px | 374 px | 18/18 | 0 |
| 430 × 844 | 398 px | 414 px | 18/18 | 0 |

`scripts/check-round-2.mjs` chama `scripts/check-round-2-widths.mjs` e mede `getBoundingClientRect().right` dos elementos renderizados, além de `scrollWidth`. A única exceção são descendentes efetivamente contidos em áreas deliberadamente roláveis já presentes na Rodada 2: abas de ficha, tabela de acessos e mapa VTT. O próprio contêiner deve caber na tela e a rolagem deve alcançar o fim; recorte da shell, cartões, cabeçalho, filtro e chips de Contratos nunca são exceções. Contratos e edição da ficha apresentaram zero elementos brutos com right acima do viewport. Os 54 carregamentos abrangem todos os padrões de rota, login e modos jogador/mestre da mesa. Filtros e seletor de personagem abertos também foram avaliados.

- `npm test`: 42/42 aprovados.
- `npm run build` com as variáveis fictícias da R2: aprovado, incluindo TypeScript e verificador do React Router de produção.
- `npm run check:stage-a`, `npm run check:stage-b`, `node scripts/check-round-2.mjs`: aprovados no mock; toda a lista de regressão do VTT repetida.
- Capturas do viewport 390 × 844 em `shots/rodada-2/correcoes/`, incluindo as duas rotas solicitadas e a região das perícias.
- Nenhuma alteração em banco, RPC, infraestrutura, dependências, componentes VTT ou regra de reentrada. Nenhuma alteração em `usePortalFeature.tsx`.
