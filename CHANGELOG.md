# Histórico de versões

Versões anteriores estão no `README.md` e nos relatórios em `docs/`.

## V0.13.2 — Ciclo 2 (aguardando merge)

### Jogador
- O rascunho também é preservado quando a internet cai por mais tempo que a validade do login.
- Falha de conexão no Salão mostra "Tentar novamente", e não "Crie seu primeiro personagem".
- Botões e links com pelo menos 44 px de área de toque.

### Staff
- Gestão de acessos utilizável no celular; "Senha" e "Cargo" levam ao formulário.
- Créditos e estoque alterados por outra pessoa durante a edição são recusados com aviso, depois que a migração for aplicada.

### Técnico
- Um título principal por página; diálogos devolvem o foco ao botão de origem.
- O modo de teste segue as regras do servidor em créditos, ofertas, contratos e cancelamento.
- Migração não aplicada: conferência de saldo e estoque, e conta suspensa sem alterar o próprio nome.
- `package.json` e rodapé com a mesma versão, conferida por teste.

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
