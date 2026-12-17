# Guilda de Thal’Maren — v0.2.0

Portal privado de RPG persistente. React, TypeScript, Vite e Supabase Auth. Vercel para avaliação não comercial.

## Desenvolvimento
Copie .env.example para .env.local e configure as variáveis públicas. npm install; npm run dev; npm run build. Nunca versionar chaves privadas ou senhas.

## Acesso
Sem cadastro público na interface. Trigger de criação rejeita usuários sem marca administrativa em app_metadata (não controlável pelo cliente). Configure também Authentication > Providers / configurações de acesso para desabilitar signups públicos no dashboard do Supabase. Quatro cargos: player, gm, admin, super_admin. O primeiro Super ADM é provisionado pelo operador autorizado do banco; não existe senha padrão ou promoção por cadastro. O e-mail da conta inicial deve ser confirmado. A função guild-accounts valida JWT com getUser, confirmação e cargo atual no banco antes de listar, criar, redefinir senha ou alterar cargos. verify_jwt=false no gateway porque a validação é feita na função; chaves privilegiadas nunca são enviadas ao frontend. Contas administrativas são criadas com email_confirm=true, cabendo ao Super ADM verificar a identidade do destinatário. Senhas novas têm mínimo de 12 caracteres; não são salvas em logs ou tabelas próprias. Auditoria registra somente ator, alvo, ação e horário. A função não permite alterar o próprio cargo. A alteração de senha pelo próprio endpoint Auth do Supabase não está bloqueada por esta interface. Antes de uso real, testar login, criação, negação de acesso por cargo, redefinição, revogação de sessões, auditoria e confirmar configurações Auth.

## Home
Navegação conforme cargo, módulos em preparação identificados como tais. A gestão de contas é a única operação administrativa implementada nesta versão. Sem dados fictícios, cobrança ou gestão de missões ainda. RLS permanece ativo. Imagens locais preservadas.

## Migrações
Em supabase/migrations. A atribuição do proprietário inicial foi feita separadamente e não é incluída em SQL público.

## V0.3.0 — módulos principais
Home com indicadores reais; fichas básicas com matriz padrão; missão e faixa de nível; reserva atômica com créditos mensais administrados manualmente; cancelamento até 48 horas; encerramento atômico com PEG e ouro; inventário e compras; ofertas de 0–10% administradas manualmente; biblioteca; boatos com validação Super ADM; arquivo; administração. Arte local recortada dos conceitos aprovados. Catálogo inicial de cinco itens sujeito à revisão. Sem dados fictícios de jogadores ou missões. Não há integração de pagamentos, renovação automatizada, espera, morte, criação completa de fichas, venda, barganha por IA ou ajuste de classe automatizado. A regra de cancelamento foi interpretada como até 48h antes; devolução só para o ciclo vigente. Regras de autorização verificadas no banco por RPCs com funções privadas e RLS. Teste E2E com contas autorizadas ainda obrigatório.

## V0.4.0 — refinamento
Edição segura de registros de personagens (sem alteração de progressão), contratos sem reservas, verbetes e rumores pendentes. Cancelamento administrativo com liberação de vagas e restituição de créditos do ciclo atual. Diálogos temáticos nativos acessíveis, detalhes e filtros de contratos, destaque do aventureiro, histórico de compras. Anotações mecânicas de ficha ainda dependem de validação do mestre.

## V0.5.0
Ficha de regras estruturada e revisão manual por mestre responsável ou ADM; lista de espera sem consumo de crédito com aviso de vagas; mensagens persistentes para reservas, cancelamentos, recompensas, evolução, compras e revisão; filtros locais e consulta da auditoria de acessos. As fichas não possuem cálculo automático integral de regras D&D, e a lista de espera notifica, sem reservar automaticamente.

## V0.6.0 — Ambientes imersivos
Mural de madeira com contratos em pergaminho e aviso vazio, mercado por balcões com ilustrações vetoriais de equipamentos, biblioteca como acervo aberto, crônicas encadernadas, registro de aventureiro e navegação de ambientes. Texturas locais e transições CSS com prefers-reduced-motion. Artes existentes reutilizadas; operações e banco inalterados. Validação visual real permanece pendente.

## V0.7.0 — Mapas de exploração
Mural de missões com quatro ramificações expansíveis por dificuldade, contagens reais conforme filtros, pergaminhos selecionáveis e detalhes com as operações já existentes. Boatos agrupados em Rumores, Confirmados e Contestados. Nenhuma conexão narrativa ou bloqueio de progressão foi inventado. Animações CSS leves, layout responsivo e movimento reduzido. Banco inalterado. Homologação visual autenticada pendente.

## V0.7.1 — Artes HD
Quatro ambientes com imagens independentes de 1440 × 810 em WebP: salão, mural de missões, mercado e biblioteca. Mantidos o login, as imagens específicas de outros registros e as regras de negócio.

## V0.8.0 — interface de jogo
Salão em cenário integral com seis destinos clicáveis e HUD compacto; menu de navegação sob demanda; mural com ramificações laterais e contrato aberto ao lado; mercado com expositor selecionável e painel de compra; ficha com brasão neutro, mochila e caminho de progressão. As artes aprovadas são utilizadas como cenário, sem textos ou botões rasterizados dos mockups. Regras, dados e permissões preservados. Layout responsivo, sem bibliotecas adicionais. Homologação autenticada no navegador pendente.

## V0.8.1 — Salão explorável
Arte independente sem interface rasterizada, com biblioteca, escadaria, quadro de contratos, arquivo, mercado e taverna físicos. Coordenadas dos pontos ancoradas à dimensão da imagem, layout de largura integral corrigido com especificidade contra CSS legado, mapa rolável em telas estreitas. Banco inalterado.

## V0.8.2 — Mural físico
Contratos reais visíveis por dificuldade em um mural de madeira com pergaminhos, selos e fios. Seleção abre o contrato integral; operações existentes preservadas. Sem alteração no banco.

## V0.8.3 — Movimento do mural
Entrada escalonada dos ramos, acomodação discreta dos pergaminhos, reflexo dos selos em interação e abertura suave dos detalhes. Animações finitas CSS de até 800 ms, respeito a movimento reduzido; nenhuma mudança em banco, regras ou dependências.

## V0.8.4 — UX autoexplicativa
Próximos passos contextuais no salão, descrições dos destinos, orientação para criar personagem ou liberar créditos, distinção entre PEG/ouro/créditos, ajuda opcional por ambiente, detalhes de contrato com rolagem automática, instruções administrativas e atalhos para resolver bloqueios. Sem mudanças nas regras ou no banco.

## V0.9.0 — Login e segurança da conta
Interface refinada, contraste, movimento reduzido, estados de validação/repetição, Caps Lock, persistência local ou por aba, ajuda de recuperação assistida, troca de senha, TOTP opt-in e desafio para sessões com fator verificado, revogação das outras sessões e testes unitários no build. Sem cadastro público no frontend. Pendências: configuração nativa de signup/rate limits, MFA obrigatório no servidor, senha temporária obrigatória, suspensão/revogação imediata, recuperação automática/SMTP e E2E autenticado. Não houve alteração das contas nem das políticas de banco nesta release.

### V0.9.0 — validação e guardas de servidor (14/12/2026)
Preview e produção READY; 7 testes de auth aprovados, TypeScript e Vite aprovados. Migração 20261214174210 aplicada após teste transacional com rollback: AAL1 sem fator válido, AAL1 com fator negado, AAL2 aceito, suspensão negada. Edge guild-accounts v2 valida suspensão e AAL para quem cadastrou fator. As 3 contas existentes não foram alteradas; nenhum fator cadastrado. MFA permanece opt-in até configuração pelos administradores. Auditor apontou senhas vazadas desativadas; npm indicou 1 vulnerabilidade alta sem identificação detalhada no log. E2E autenticado, recuperação por e-mail, troca obrigatória de senha temporária, interface de suspensão e revogação imediata de todos os tokens pendentes. Sem contratação paga.

## V0.9.1 — Entrada cinematográfica
Nova composição com cenário em tela cheia à esquerda, portal dedicado à direita, brasão sobre formulário, tipografia editorial e versão mobile reorganizada. Reutiliza arte limpa do salão; autenticação e banco preservados.

## V0.9.2 — Estandarte de entrada
Login central em estandarte vinho com trama vetorial, bordado dourado, haste e cordões. Cenário integral existente; campos reais, responsividade e autenticação preservados. Sem nova dependência.

## V0.9.3 — Estandarte refinado
Refinamento baseado na captura real: estandarte maior, veludo com dobras e textura procedural, bordado irregular, metal envelhecido, tipografia e campos maiores e cenário do salão mais detalhado. Autenticação, permissões e banco inalterados. Validação de build e revisão visual pelo usuário.

## V0.9.4 — Mural horizontal de contratos
Mural inspirado na referência aprovada: filtros à esquerda, estandartes por dificuldade, contratos em pergaminhos horizontais, detalhe real à direita e estados reais de reserva. Mantidas as operações e regras existentes, sem criar missões fictícias. Em telas menores, detalhe abaixo. Nomes de mestres somente quando autorizados pelos dados disponíveis; participantes apresentados como ocupação agregada.

## V0.10.0 — Mesa virtual experimental
Acesso por reserva confirmada no mural e painel da Sala dos Mestres. Abertura e fechamento explícitos, grade de demonstração, tokens de personagens reservados e rolagens no servidor. Estado persistido por missão, acesso validado por RPC privada, atualização de 5 em 5 segundos enquanto a aba está visível. Sem mapas personalizados, voz/vídeo ou fog of war nesta versão.

## V0.10.1 — Ficha rápida no VTT
Card de PV atuais/máximos, dano, cura, CA, iniciativa e deslocamento, ficha completa em modal, atributos e inventário. Atualização atômica e limitada aos PV válidos no registro original, mantendo a revisão para alterações de vida. Ficha completa carregada sob demanda. Acesso restrito ao personagem da reserva ou mestre autorizado. Sem tabelas adicionais.
