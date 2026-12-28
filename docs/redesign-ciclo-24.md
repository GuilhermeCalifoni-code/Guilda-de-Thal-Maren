# Ciclo 24 — Música da taverna

Versão V0.29.0. Só front; nenhuma migração.

## O que mudou para quem usa

- Um botão com uma nota musical no cabeçalho abre o painel **Música da taverna**: Tocar/Pausar, volume e três camadas (Lareira, Burburinho e Batida).
- A música é um lo-fi lento (70 batidas por minuto) com acordes de jazz em tom menor num piano elétrico abafado, baixo macio, batida de escovinha bem baixa, chiado de vinil, lareira estalando e conversa distante com tilintar de canecas.
- É composta na hora no navegador, a partir de quatro progressões que se alternam a cada oito compassos. Nunca se repete igual de uma visita para outra.
- Sempre começa parada. Volume e camadas ficam guardados no aparelho.
- Ao trocar de tela, continua. Na mesa, cai para 35% do volume e volta ao sair; ali, um botão no canto inferior direito aparece enquanto ela toca.

## Como funciona

- `src/lib/tavernAudio.ts`: harmonia, sorteio com semente e agenda (puros, testados), o motor (Web Audio) e o controle único da aba.
- `src/app/shell/TavernMusic.tsx`: botão e painel. `src/styles/lanterna/music.css`: estilo, só com tokens (novo token `--ln-shadow`).
- `src/app/Layout.tsx`: abaixa o volume na rota da mesa e para a música ao sair da conta. Nenhum arquivo da mesa mudou.
- Saída com compressor suave e limitador. Na amostra de 20 s no volume máximo, o pico ficou abaixo de −1 dBFS.
- `node scripts/render-taverna.mjs saida.wav 20` gera uma amostra para ouvir.

## Verificação

- `tests/ciclo-24-taverna.test.mjs`: acordes, extensão das vozes, semente, agenda, fator da mesa e preferências.
- `scripts/check-ciclo-24.mjs`: botão em 360, 390 e 1440 px (jogador e modo mestre), sem rolagem horizontal, teclado (Enter abre, Esc fecha e devolve o foco), começa parada, o AudioContext liga ao tocar e suspende ao pausar, 35% na mesa, movimento reduzido e nenhum pedido de rede.
- Checklist da mesa: `check-stage-a.mjs` e `check-ciclo-18-mapa.mjs`.

## Depois, se o Guilherme quiser

- Faixas próprias em `public/assets/audio` (precisam de licença e aumentam o peso do site).
