-- Décision du 2026-12-23 : offre Éco à 500 FCFA pour 2 compteurs ; Essentiel
-- (1 000 FCFA) passe de 2 à 3 compteurs. Rejouable sans effet : les prix et
-- limites modifiés ensuite dans le back-office ne sont pas écrasés.
insert into public.plans (code, name, description, price_fcfa, max_meters, channels, history_days, sort)
values ('eco', 'Éco', '2 compteurs, alertes par notification et email, historique illimité',
        500, 2, array['push', 'email'], null, 1)
on conflict (code) do nothing;

update public.plans
set max_meters = 3, description = 'Jusqu''à 3 compteurs, alertes par notification et email, historique illimité'
where code = 'essentiel' and max_meters = 2;
