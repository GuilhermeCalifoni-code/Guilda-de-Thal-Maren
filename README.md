# Guilda de Thal’Maren

Portal de RPG persistente — v0.1.3.

React + TypeScript + Vite + Supabase Auth. Vercel para avaliação não comercial. Não inserir chaves privadas no GitHub. O banco e a infraestrutura são exclusivos deste projeto.

## Desenvolvimento
Copie .env.example para .env.local, configure as variáveis públicas e execute npm install e npm run dev. npm run build gera dist. Configure Site URL e Redirect URLs no Supabase para o domínio oficial e localhost:5173, conforme necessário. Teste cadastro, confirmação por e-mail, login, logout e recuperação com conta autorizada antes do lançamento. Google e Discord ainda não habilitados. O serviço padrão de e-mail do Supabase tem limites; configure SMTP antes de convidar usuários externos.

## Escopo inicial
Autenticação, perfis e área autenticada. Missões, PEG, mercado e Hotmart serão módulos posteriores. Não há cobrança nesta prévia. A promoção de cargos é feita exclusivamente por administrador de banco autorizado. Migração inicial em supabase/migrations.

## Identidade visual
Artes locais em `public/assets/`: fundo desktop, fundo mobile e marca recortada. WebP compacto para carregamento rápido. Autenticação e políticas do banco preservadas.

## V0.1.3 — Tela de login
Composição baseada na referência aprovada. Fundos WebP próximos da resolução original, marca WebP com canal alfa real, hierarquia editorial e layout adaptado a telas estreitas. A sessão continua persistente e os provedores sociais permanecem desabilitados até configuração. Sem alterações no backend.
