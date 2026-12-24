# Histórico de versões

Versões anteriores estão no `README.md` e nos relatórios em `docs/`.

## V0.13.1 — Ciclo 1 (aguardando merge)

### Jogador
- A renovação automática do login não apaga mais o que estava sendo digitado.
- Quem está na lista de espera consegue reservar quando abre vaga.
- O texto dos créditos não promete mais uma renovação automática que não existe.
- A virada do mês passa a valer mesmo com a página aberta.
- O Salão mostra a mesa que já começou e usa o personagem ativo.
- Falha de conexão em Contratos e Personagens mostra erro com opção de repetir, e não uma lista vazia.
- Cada página tem seu título na aba. Endereço inexistente ou sem permissão mostra aviso.
- Erro inesperado mostra uma tela em português com "Recarregar".

### Staff
- "Definir créditos" abre com o saldo atual e pede confirmação de/para.
- "Atualizar oferta" abre com o estoque e o desconto atuais.
- Resultado das ações sempre visível, contraste corrigido na Sala dos Mestres e "Gerenciar contrato" leva ao painel.
- Trocar de contrato na Sala dos Mestres não leva mais o relato escrito para o encerramento do outro.
- Contrato futuro explica por que o encerramento está bloqueado, em vez de "Processando…".

### Técnico
- `react-router` 7.9.6 → 7.18.8.
- Migração não aplicada: valor do ouro legível na mensagem de recompensa e dois índices em compras.
