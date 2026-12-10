# Operação V0 — checklist de homologação e imersão
Data: 2026-12-09. Base: V0.3.0 publicada (01db066) e correção de provisionamento no banco. Meta de demonstração: 10/12/2026.
 
## Estado constatado
- 2 contas, 2 perfis Super ADM, incluindo Gus confirmado.
- 0 personagens, missões, reservas, relatórios, compras, boatos e contas de créditos.
- 5 itens e 1 verbete inicial.
- Testes transacionais anteriores passaram com rollback. Fluxos completos no navegador ainda não homologados.
- [x] Deploy READY e banco respondendo.
- [x] Correção do bloqueio de provisionamento aplicada; existência do segundo Super ADM confirmada.
- [ ] Não considerar uma interface implementada como funcionalidade homologada sem evidência.

## P0 — bloqueadores da demonstração
- [ ] AUTH-01: login/logout, persistência, credenciais inválidas, criação e redefinição por Super ADM; conferir os quatro cargos com contas autorizadas.
- [ ] AUTH-02: impedir cadastro público pela configuração nativa e pelo backend; testar acesso indevido por API; tratar troca de senha e revogação de sessões; não expor senhas.
- [ ] CHAR-01: criação válida, persistência, seleção e edição segura de ficha; impedir alteração arbitrária de nível, ouro e PEG; indicar restrições com clareza.
- [ ] MISSION-01: criar, visualizar detalhes, reservar personagem compatível, debitar um crédito e bloquear vagas excedentes e duplicadas.
- [ ] MISSION-02: validar limite de 48h, cancelamento e restituição conforme ciclo; explicitar regra do ciclo anterior; testar fuso horário.
- [ ] GM-01: participantes, presença, recompensas, relatório e encerramento sem duplicação; confirmar progressão e histórico.
- [ ] MARKET-01: selecionar personagem, comprar com ouro, conferir preço, estoque, saldo, inventário e falhas sem efeito parcial.
- [ ] ADMIN-01: liberar créditos manualmente, conferir saldo; verificar permissões para cadastro de produtos e edição de ofertas.
- [ ] DATA-01: criar cenário demonstrativo isolado ou claramente identificado, sem inventar cânone nem misturar registros reais; não forçar datas/recompensas reais.
- [ ] QA-01: executar jornada completa por navegador, em desktop e mobile, verificar console, erros de API, RLS e comportamento concorrente; registrar evidência.
- [ ] QA-02: substituir erros SQL crus, mensagens genéricas e confirmações nativas por mensagens e diálogos acessíveis.
 
## P1 — identidade visual e produto por tela
- [ ] UI-01: design system compartilhado, paleta carvão/bronze/dourado, tipografia editorial nos títulos e legível nos controles, ícones consistentes, contraste e foco visível.
- [ ] UI-02: artes dedicadas sem textos/UI incorporados, fundos nítidos, emblema transparente, thumbnails e retratos locais otimizados; evitar imagem repetida para itens distintos.
- [ ] UI-03: skeletons, estados vazios temáticos, notificações de sucesso/erro, modal de confirmação e detalhes; navegação mobile e teclado.
- [ ] HOME-01: painel com próximas mesas, contratos, personagem ativo, créditos separados de ouro e PEG, notícias e aviso de evolução; atalhos por cargo.
- [ ] CHAR-02: ficha em abas, retrato, raça/classe/subclasse, PV, CA, deslocamento, iniciativa, salvaguardas, perícias, proficiências, habilidades, magias, equipamento e história; regras D&D 5e 2014 conforme licenciamento.
- [ ] CHAR-03: assistente de evolução com escolhas de classe e validação; morte/inatividade, histórico de alterações e upload de retrato seguro.
- [ ] MISSION-03: contratos ilustrados, missão em destaque, detalhes completos, filtros de faixa de nível/dificuldade/mestre/data/vagas, agenda e reservas.
- [ ] MARKET-02: comerciantes ilustrados, preços oficiais, detalhes de itens, histórico de compras, inventário equipado; ofertas de até 10%.
- [ ] LORE-01: páginas de locais/NPCs/facções, imagens, edição de verbetes, vínculos entre eventos e registros, favoritos.
- [ ] RUMOR-01: quadro de pergaminhos, status rumor/confirmado/contestado, edição e moderação, autoria e data.
- [ ] ARCHIVE-01: diário de expedições com filtros, detalhes de relatórios e histórico individual.
- [ ] GM-02: painel próprio com agenda, roster, edição e cancelamento administrativo de missões, distribuição individual e confirmação de encerramento.
- [ ] ADMIN-02: acessos com busca/filtros, estados ativos/inativos, edição, suspensão, auditoria consultável e proteção contra remoção do último Super ADM.
- [ ] ADMIN-03: painel operacional com indicadores reais, histórico de créditos e transações.
 
## P2 — expansão após demonstração
- [ ] WAIT-01: lista de espera e aviso de vagas.
- [ ] ECON-01: rotação automática de ofertas, venda/transferência de itens e histórico econômico.
- [ ] AI-01: barganha com NPCs, limites de desconto e validação no backend, sem conceder itens ou saldo pela IA.
- [ ] PAY-01: integração Hotmart e renovação de créditos com idempotência, cancelamentos e reembolso; até lá, operação manual.
- [ ] NOTIF-01: notificações persistentes de evolução, reservas, sessões e eventos.
- [ ] OPS-01: backups, monitoramento, testes automatizados, vínculo contínuo de deploy e revisão de segurança; proteção contra senhas vazadas.
- [ ] OPS-02: verificar hospedagem compatível com operação comercial antes de cobrar; manter prévia atual não comercial.
 
## Critério de aceite
Cada item só é concluído quando a interface corresponde ao design, a persistência é conferida, erros previsíveis são tratados, permissões são testadas e evidências ficam registradas. P0 antes de expansão. Sem dados falsamente apresentados como reais.

## V0.4.0 — execução parcial
- Edição de registros, cancelamento administrativo, filtros e detalhes de contratos, diálogos e histórico de compras implementados no código. Não equivalem à homologação E2E.
- Restam ficha mecânica completa, gestão de membros ampliada, imagens individuais, automações, integrações e validação em navegador.

## V0.5.0 — execução
- Ficha estruturada e revisão, lista de espera e mensageiros implementados; busca e auditoria administrativa. Sem alegação de homologação completa.

### Evidência de QA — V0.5.0
- [x] Vercel: READY, domínio oficial associado, commit de frontend 46fa82d.
- [x] Teste SQL transacional sob role authenticated: edição de ficha ignora alterações de PEG, nível e ouro; contrato sem reservas editável; contrato reservado bloqueia edição; cancelamento administrativo restaura crédito do ciclo atual.
- [x] Teste SQL transacional com dois usuários confirmados: ficha enviada e aprovada; lista de espera sem débito; privacidade de notificações por proprietário; cancelamento abre vaga e gera aviso; reserva encerra espera; relatório distribui PEG e ouro e gera mensagens; leitura de mensagens.
- [x] Bug de ambiguidade SQL descoberto durante QA e corrigido na migração 20261209202845; repetição do teste bem-sucedida.
- [x] 13 tabelas guild_* com RLS; acesso anônimo às novas RPCs negado; nenhum personagem/contrato de teste persistiu.
- [x] Auditor de segurança: resta alerta de proteção contra senhas vazadas; nenhuma outra ocorrência retornada.
- [ ] E2E autenticado por navegador: DNS/rede do ambiente indisponível para o domínio; não homologado.
- [ ] Não confundir ausência de logs de runtime da Vercel com ausência de erros no navegador.
- [ ] Regras de D&D automáticas, retratos individuais, novas artes por missão/item, calendário, suspensão, gestão financeira completa, integração/renovação Hotmart, ofertas automáticas e barganha IA permanecem abertas. Lista de espera avisa vagas sem garantir prioridade ou reserva automática. Ficha mecânica é registro manual revisável, não motor de regras.

## V0.6.0 — Ambientes imersivos
Mural de madeira com contratos em pergaminho e aviso vazio, mercado por balcões com ilustrações vetoriais de equipamentos, biblioteca como acervo aberto, crônicas encadernadas, registro de aventureiro e navegação de ambientes. Texturas locais e transições CSS com prefers-reduced-motion. Artes existentes reutilizadas; operações e banco inalterados. Validação visual real permanece pendente.

## V0.7.0 — Mapas de exploração
Mural de missões com quatro ramificações expansíveis por dificuldade, contagens reais conforme filtros, pergaminhos selecionáveis e detalhes com as operações já existentes. Boatos agrupados em Rumores, Confirmados e Contestados. Nenhuma conexão narrativa ou bloqueio de progressão foi inventado. Animações CSS leves, layout responsivo e movimento reduzido. Banco inalterado. Homologação visual autenticada pendente.
