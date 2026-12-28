# Ciclo 23 — Dados na mesa: rolagem pela ficha, efeitos e animação (V0.31.0)

Em cima do ciclo 22 (PR #31), que está em cima dos ciclos 21 (#30) e 20 (#28). Nenhum tem merge.

**Exceção à regra 3:** o Guilherme pediu mudanças na mesa virtual neste ciclo. Mudaram `GuildVtt.tsx` e `VttMap.tsx`, com peças novas em `VttRolls.tsx`, `VttEffects.tsx` e `VttDice.tsx`; `vtt.css` e `vtt-utils.mjs` ficaram iguais. O checklist inteiro do VTT passou.

## O que muda para quem joga

- **Rolar pela ficha.** No painel de dados, "Pela ficha" tem cinco abas: Testes (atributos e iniciativa), Perícias, Resistências, Ataques (armas equipadas e magias de ataque) e Magias. Cada linha mostra o bônus e vira um botão.
- **Normal · Vantagem · Desvantagem.** Tocar numa rolagem abre três botões grandes, com o foco em Normal; Esc cancela. Se a regra já dá vantagem ou desvantagem, o aviso aparece antes ("Já vem com desvantagem: Armadura.").
- **O servidor faz a conta.** Atributo, proficiência, especialização, Faz-Tudo, bônus mágico, estilo de luta e efeitos. O registro mostra tudo numa linha: "1d20 (14) + 3 SAB + 2 prof + 1d4 Bênção (3) = 22". 20 e 1 naturais têm cor e texto ("Crítico!", "Falha crítica" no ataque; "20 natural", "1 natural" nos testes).
- **Vantagem e desvantagem da regra:** Envenenado e Amedrontado (testes e ataques), Cego, Caído e Impedido (ataques), Impedido (resistência de Destreza), Invisível (vantagem no ataque), armadura ou escudo sem proficiência (Força e Destreza) e armadura que atrapalha a Furtividade. Vantagem com desvantagem vira normal, e o registro diz "vantagem e desvantagem se anulam".
- **Dano.** Depois do ataque, "Rolar dano" (uma vez, só quem atacou). No crítico, os dados dobram e os bônus não. Magias de resistência mostram a CD; cura soma o atributo; o círculo acima soma os dados da magia. O espaço gasto continua marcado na ficha pelo jogador.
- **Efeitos entre personagens.** "Aplicar efeito" na ficha de quem conjura: Bênção (até 3 alvos), Orientação, Escudo da Fé e Resistência, se a magia estiver pronta. Os efeitos aparecem no boneco (✦), na lista dos aventureiros e na ficha de quem recebeu, com quem aplicou. Orientação e Resistência somem depois de uma rolagem; a nova concentração encerra a anterior; duas Bênçãos não somam. Quem aplicou ou o mestre retira.
- **Animação dos dados.** O dado gira desde o toque e cai no número do servidor (até 640 ms); as rolagens dos outros aparecem menores. Com movimento reduzido, nada gira: o número só esmaece. "Animação dos dados" desliga, e o aparelho lembra.

## O que muda para o mestre

- Rola por qualquer personagem da mesa ("Mira (pelo Mestre)").
- Cria um efeito próprio, com nome, dados até 1d6 (positivos ou negativos), bônus de −5 a +5 na CA, no acerto e no dano, e usos de 1 a 3. Limpa todos os efeitos da mesa.

## Banco

Migração `20261228220000_guild_ciclo23_mesa.sql`, escrita e **não aplicada**. Entrega o interruptor `vtt_rolls` ligado.

- `guild_vtt_rooms.effects` (lista, até 40), limpa quando a mesa fecha. Efeito de quem saiu da reserva (ou para quem saiu) deixa de valer.
- `private.guild_effect_presets()`: a lista fechada, igual a `src/lib/effects.ts` (um teste compara).
- `public.guild_vtt` → `private.guild_vtt_play`: `roll_check`, `roll_attack`, `roll_damage`, `effect_add`, `effect_remove`, `effect_clear`. Todo o resto passa para `private.guild_vtt_marks` como antes, e "state" é chamado antes de cada ação nova. A ficha da mesa (`sheet`) ganha `play` com a conta e as magias prontas.
- A rolagem nova guarda os campos de sempre (`sides`, `count`, `modifier`, `roll_mode`, `dice`, `result`, `name`, `at`), para o site atual continuar mostrando, e acrescenta `kind`, `label`, `breakdown`, `total`, `crit`, `fumble`, `review`, `mode` e `mode_reasons`. A conta de quem rolou não sai para a mesa (vai `mine`).
- `private.guild_stats_compute` versão 3, mesma assinatura: efeitos na CA (Escudo da Fé).
- Uma rolagem pela ficha por segundo por pessoa.

Guardas: recusa se faltar o ciclo 22 ou o 18, se já tiver sido aplicada, ou se `public.guild_vtt` não for a do ciclo 18. As três foram conferidas.

Verificação, num Postgres 16 local com todas as migrações (menos a do MFA):
- `supabase/tests/ciclo-23.sql`: entrega, permissões, mesa fechada, interruptor, acesso, testes, perícias, resistências, iniciativa, condições, armadura, ataques, duas mãos, crítico e dano uma vez, magias (fora da ficha, não preparada, círculo, sempre preparadas da subclasse), efeitos (alvos, concentração, usos, um por magia, saída da reserva, efeito do mestre, limite de 40, retirar e limpar), mestre rolando por outra ficha, registro de 20, dado livre como antes e mesa fechada. Passou.
- `supabase/tests/stats-vectors.sql`: 41 casos (2 novos, com efeitos). Passou.
- Os scripts antigos foram repetidos e passaram; `ciclo-8.sql` ganhou `vtt_rolls` na lista de interruptores que ignora.

## Tráfego da mesa

Medido no banco local, leitura da mesa ("state"):

| Situação | Bruto | gzip |
|---|---|---|
| 20 rolagens livres (como hoje) | 4,5 kB | 1,0 kB |
| 20 ataques pela ficha | 11,5 kB | 1,4 kB |
| Mais uma Bênção em 3 alvos | 12,6 kB | 1,6 kB |
| Ficha da mesa (`sheet`), só quando muda o personagem ou um efeito dele | 3,4 kB | 1,3 kB |

A conta da ficha nunca vai na leitura periódica.

## Fora do ciclo

- Gasto automático do espaço de magia, Rajada Mística com vários raios num toque e Raio Ardente com raios a mais.
- Vantagem e desvantagem de situações que o servidor não vê (alvo caído, ataque à distância de perto, Sorte do Halfling).
- Efeitos de outras magias e de características de classe (Inspiração de Bardo, Ataque Furtivo).

## Conferência

- `npm run build`: passou (435 testes).
- Pacote inicial: 204,40 → 206,72 kB (gzip). A ficha de rolar e os efeitos carregam sob demanda.
- `scripts/check-ciclo-23.mjs`: sem rolagem horizontal em 360, 390 e 1440; teclado (aba, perícia, foco em Normal, Esc); aviso da Furtividade; conta na linha; Bênção nos alvos, marca no boneco, crítico e dano uma vez; cura com círculo; animação (gira, cai em até 640 ms, movimento reduzido só esmaece, interruptor lembrado); mestre; banco sem a migração.
- VTT: `check-stage-a.mjs`, `check-ciclo-18-mapa.mjs` e `check-vtt-movimento.mjs`, tudo certo.
- `usePortalFeature.tsx`: 237 linhas.
