# Ciclo 22 — Ficha automática com as listas do SRD (V0.30.0)

Em cima do ciclo 21 (PR #30), que está em cima do ciclo 20 (PR #28). Nenhum dos três tem merge.

## O que muda para quem joga

- **Ficha guiada, como no D&D Beyond.** O editor deixa de ser texto livre nas partes de regra:
  - **Perícias e resistências:** caixas de marcar com o bônus calculado ao lado. As opções seguem a classe e a raça ("Da classe 2/2 · Tudo escolhido"); o que não é opção fica bloqueado. A estrela de especialização só aparece para quem a classe dá (Bardo e Ladino), com contador. Faz-Tudo do Bardo em uma caixa.
  - **Proficiências:** armaduras em caixas; armas em etiquetas com "Acrescentar arma" (grupos e cada arma do SRD). Já vêm preenchidas pela classe, pela raça e pela subclasse, com "Voltar ao que a classe e a raça dão". Conta da CA sem armadura (Bárbaro, Monge, dracônica), estilo de luta, atributo de conjuração e bônus extras em listas.
  - **Magias:** só a lista da classe e só os círculos ao alcance no nível. Busca, filtro por círculo e por escola, e contadores "Truques 3/3" e "No grimório 8/10 · Faltam 2 magias". Passou do limite, o contador avisa e a caixa trava. Cada magia tem "Detalhes" com tempo, alcance, componentes, duração e um resumo curto nosso.
  - **Ataques:** saem sozinhos das armas equipadas na mochila e das magias que rolam, com o bônus para acertar, a CD e o dano já calculados. Arma sem proficiência avisa que o bônus não entra. "Usar a CA e a iniciativa calculadas" copia os números para o Combate.
  - **Equipamento:** vem da mochila, com o link para ela.
  - **Anotações da versão anterior:** o texto antigo de perícias, resistências, proficiências, magias, espaços, equipamento e CA, recolhido, só para ler.
- **Primeira abertura:** a ficha montada nasce do texto antigo (perícias, resistências e os nomes de magias que batem com o SRD) e da classe. O jogador confere e salva; a ficha vai para a revisão do mestre, como hoje.
- **Na ficha, aba Magias:** ataque e CD de magia, espaços de magia (tocar marca como gasto; "Descanso longo" zera; no Bruxo, "Descanso curto ou longo") e, para quem prepara (Clérigo, Druida, Paladino, Mago), "Preparadas hoje" com contador. Tudo isso grava na hora e **não** volta para revisão.
- **Visão geral:** um bloco "Ataques" com a conta pronta.
- **Criação:** o assistente ganhou o passo "Magias" para quem conjura no 1º nível (truques e magias, ou o grimório do Mago). Quem não conjura não vê o passo. A ficha montada é gravada logo depois da criação.
- **Subir de nível:** a evolução mostra "Magias novas" quando a tabela dá truques ou magias a mais. Ao abrir o editor depois de subir, a ficha acompanha a tabela sozinha (Faz-Tudo, resistências do nível, lista de quem prepara).
- **Atribuição do SRD** em português, com o texto original em inglês recolhido logo abaixo.

## Banco

Migração `20261228210000_guild_ciclo22_ficha.sql`, escrita e **não aplicada**. Entrega o interruptor `sheet_build` ligado.

- `guild_characters.sheet_build` (até 16.000 bytes) e `sheet_play` (até 4.000), objetos, com `{}` de padrão.
- `public.guild_sheet` → `private.guild_sheet`, só o dono:
  - `build_save {character_id, build, expected?}`: confere tudo (`private.guild_sheet_build_check`), recusa se a ficha mudou desde que a tela leu, volta a ficha para `pending` e registra no histórico. A mesma ficha de novo não mexe na revisão. Magia que sai da ficha deixa de estar preparada.
  - `play_save {character_id, play}`: espaços gastos (nove números de 0 a 4) e preparadas (só entre as magias da ficha). Sem revisão e sem histórico.
- `private.guild_srd_spells`: as 60 magias do SRD que rolam dano ou cura (modo, resistência, dados, tipo, soma do modificador, escala do truque, dado por círculo). Gerada de `src/lib/srd/spells.ts` por `scripts/srd-spells-sql.mjs` entre `-- srd:begin` e `-- srd:end`; um teste relê a migração e compara. Nenhum cliente lê a tabela: é para as rolagens do servidor no ciclo 23.
- `private.guild_stats_compute` versão 2, mesma assinatura: com `build` (e `spells`) na entrada, soma proficiência só nas armas da lista, resistências, perícias (proficiência, especialização, Faz-Tudo), iniciativa, CA do Bárbaro, do Monge e dracônica, estilos Arquearia, Defesa e Duelismo, armadura ou escudo sem proficiência (aviso e `disadvantage`), Força abaixo da exigida (`slowed`) e o ataque e a CD de magia com as magias que rolam. Sem ficha montada, as chaves antigas saem como no ciclo 20.
- `sheet_details`, `guild_sheet_check` e `sheet_save` continuam iguais; a mesa virtual segue lendo o texto. O editor refaz o texto de perícias e resistências a partir da ficha montada, guardando as anotações soltas.

Guardas: recusa se faltar o ciclo 21 (ou o 20), ou se a ficha automática já existir.

Verificação, num Postgres 16 local com todas as migrações do repositório (menos a do MFA):
- `supabase/tests/ciclo-22.sql`: entrega da migração, colunas, todas as recusas do `build_save` e do `play_save`, revisão, `expected`, magia desfeita das preparadas, interruptor, mestre, ADM, sem login, leitura e a conta nova com as magias do servidor. Passou.
- `supabase/tests/stats-vectors.sql`: 39 casos (25 novos), os mesmos de `computeStats`. Passou.
- Guardas conferidas à parte: aplicar duas vezes e aplicar sem o ciclo 21 são recusados.
- Os scripts antigos foram repetidos nesse banco e passaram; `ciclo-8.sql` ganhou `sheet_build` na lista de interruptores que ignora.

## Fora do ciclo

- Círculo da Terra (Druida): as magias do círculo dependem do terreno e não entram sozinhas.
- Talentos, multiclasse e magias de outras fontes: o jogador acrescenta à mão e o mestre confere.
- O mestre ainda não vê a ficha montada na revisão (vê o texto, que agora acompanha as perícias e resistências).
- Rolagens no servidor ficam para o ciclo 23.

## Conferência

- `npm run build`: passou.
- Tamanho da entrada: 201,27 → 204,40 kB (gzip), +3,1 kB. As listas de magias ficam num pedaço sob demanda.
- `scripts/check-ciclo-22.mjs`: ficha, editor e assistente sem rolagem horizontal em 360, 390 e 1440; contadores e travas; busca e filtros de círculo e escola; ataques calculados; espaços pelo teclado e descanso; anotações antigas recolhidas pelo teclado; salvar envia a ficha montada e o texto da mesa; clériga com a ficha antiga organizada na primeira abertura e preparadas; guerreiro com estilo Defesa; passo "Magias" só para quem conjura; banco sem a migração; atribuição em português.
- Repetidos e certos: `check-ciclo-7.mjs`, `check-ciclo-20.mjs`, `check-ciclo-21.mjs`.
- VTT intocado: `check-stage-a.mjs` e `check-ciclo-18-mapa.mjs`, tudo certo.
- `usePortalFeature.tsx`: 237 linhas.
