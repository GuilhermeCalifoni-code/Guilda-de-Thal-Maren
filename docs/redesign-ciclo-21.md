# Ciclo 21 — Mercado: venda, raridade e itens mágicos (V0.28.0)

Em cima do ciclo 20 (PR #28), ainda sem merge.

## O que muda para quem joga

- **Três abas no Mercado**, como no D&D Beyond:
  - **Equipamento:** Armas, Armaduras, Equipamentos, Consumíveis e Materiais.
  - **Itens mágicos:** por tipo (Armas, Armaduras e escudos, Poções e pergaminhos, Maravilhosos), por raridade e "Só o que pede sintonia".
  - **Vender:** o balcão do comerciante.
- **Raridade escrita e com cor** (Comum, Incomum, Raro, Muito raro, Lendário, Artefato). A cor nunca é a única pista, e todas passam de 7:1 de contraste nas telas medidas.
- **Vender:** o comerciante paga **50%** do que o personagem pagou pelo item (ou do preço de catálogo, se veio de presente), ou seja, 50% de desconto. Confirmação com o valor e a bolsa antes e depois. O que está no corpo não vai ao balcão ("Desequipe antes de vender").
- **Compra ainda no prazo de devolução** aparece como "Devolver por X", que paga o valor cheio. Compra vendida não volta pela devolução.
- **Extrato:** "Vendeu …". Na mochila, "Usados" mostra "vendido por X".
- **Mensagem:** "O comerciante comprou … de … por …".

## O que muda para a administração

- **Importar do SRD** (na área de itens): busca no catálogo do SRD 5.1 em português, com o nome original ao lado (231 itens, 125 mágicos, mais as variações +1/+2/+3 com arma ou armadura de base). Mostra raridade, sintonia e o efeito na ficha; ajusta preço, estoque e raridade; não importa o mesmo item duas vezes.
- Preço sugerido: o do SRD no equipamento comum; nos mágicos, a faixa da raridade (comum 50–100 PO, incomum 101–500, raro 501–5.000, muito raro 5.001–50.000, lendário acima de 50.000).
- Atribuição da licença CC-BY-4.0 do SRD 5.1 no fim da Biblioteca.

## Banco

Migração `20261228200000_guild_ciclo21_mercado.sql`, escrita e **não aplicada**. Entrega o interruptor `sell` ligado.

- `guild_ledger`: motivo `venda` (a lista só cresce, conferida antes de recriar a restrição).
- `guild_purchases.sold_at`; `guild_items.srd_id` com índice único parcial.
- `private.guild_sell_percent()` = 50. O front usa a mesma constante (`src/lib/market.ts`), e um teste lê a migração.
- `public.guild_trade` → `private.guild_trade`: `sell` (dono, uma unidade guardada, a compra em aberto fora do prazo, só entre as mais novas que cabem na mochila; confere o valor visto) e `item_import` (ADM e Super ADM, efeitos pela validação do ciclo 20).
- Gatilho em `guild_purchases`: compra vendida não é devolvida, sem recopiar `guild_action`.

Guardas: recusa se faltar o ciclo 20 ou o 17, se já tiver sido aplicada, ou se a lista de motivos do extrato não for a do ciclo 6.

Verificação: `supabase/tests/ciclo-21.sql` passou num Postgres 16 local com todas as migrações do repositório (menos a do MFA). Os scripts antigos foram repetidos nesse banco e passaram; `ciclo-8.sql` ganhou `sell` na lista de interruptores que ignora. Os 375 itens do catálogo (com as variações) passaram por `private.guild_item_effects_check`.

## Fora do ciclo

- Unidade de presente misturada com compra no prazo: o balcão pede "Devolver" até o prazo acabar (no máximo 24 horas). Mesmo caso se o personagem jogou depois da compra: a devolução recusa e a venda espera o prazo.
- Efeitos que o formato do ciclo 20 não descreve (Força 19 das manoplas, vantagens, cargas) ficam sem efeito na ficha, com "o mestre aplica" na descrição.
- O tipo do item mágico sai do efeito (arma, armadura, consumível); anéis, varinhas e afins ficam em "Maravilhosos".

## Conferência

- `npm run build`: passou (417 testes).
- `scripts/check-ciclo-21.mjs`: sem rolagem horizontal em 360, 390 e 1440 nas três abas; abas pelo teclado; filtros; contraste dos rótulos de raridade; venda com confirmação, devolução e desequipar; extrato; banco sem a migração; importação em 360, 390 e 1440; atribuição na Biblioteca.
- VTT intocado: `check-stage-a.mjs` e `check-ciclo-18-mapa.mjs`.
- `usePortalFeature.tsx`: 237 linhas.
