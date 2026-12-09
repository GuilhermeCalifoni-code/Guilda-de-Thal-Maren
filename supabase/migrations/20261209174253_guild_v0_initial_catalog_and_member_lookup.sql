create function private.guild_member_list() returns table(id uuid,display_name text,role text) language plpgsql stable security definer set search_path='' as $$ begin
 if auth.uid() is null or coalesce(private.guild_role(),'') not in ('admin','super_admin') then raise exception 'Acesso administrativo necessário';end if;
 return query select p.id,p.display_name,p.role from public.profiles p order by p.display_name limit 500;
 end $$;
revoke all on function private.guild_member_list() from public,anon,authenticated;
grant execute on function private.guild_member_list() to authenticated;
create function public.guild_member_list() returns table(id uuid,display_name text,role text) language sql security invoker set search_path='' as $$ select * from private.guild_member_list() $$;
revoke all on function public.guild_member_list() from public,anon,authenticated;
grant execute on function public.guild_member_list() to authenticated;
insert into public.guild_items(name,description,category,price_cp,stock,discount,art) values
('Espada longa','Equipamento comum de aventura. Catálogo inicial sujeito à revisão da Guilda.','Armas',1500,10,10,6),
('Espada grande','Arma de duas mãos. Catálogo inicial sujeito à revisão.','Armas',5000,5,0,6),
('Escudo','Equipamento defensivo. Catálogo inicial sujeito à revisão.','Armaduras',1000,10,0,6),
('Armadura de couro','Proteção leve. Catálogo inicial sujeito à revisão.','Armaduras',1000,8,0,6),
('Poção de cura','Consumível de recuperação. Catálogo inicial sujeito à revisão.','Consumíveis',5000,12,0,7);
insert into public.guild_lore(author_id,title,category,body,art)
select id,'O mundo de Thal’Maren','História','Thal’Maren é um mundo formado por três grandes ilhas. A cidade-sede da Guilda funciona como centro de operações, comércio e distribuição de contratos. As missões são independentes e compartilham um universo que cresce pelas escolhas dos aventureiros. Fonte: documento de concepção e regulamento da Guilda.',0 from public.profiles where role='super_admin' order by created_at limit 1;
