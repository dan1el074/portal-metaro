INSERT INTO tb_role (authority, title, title_url, parent, parent_url, activated)
SELECT 'ROLE_ORDER_DATE_CHANGE', 'Alterar data de OF', '/order-date-change', 'PCP', '/pcp', TRUE
WHERE NOT EXISTS (SELECT 1 FROM tb_role WHERE authority = 'ROLE_ORDER_DATE_CHANGE');
