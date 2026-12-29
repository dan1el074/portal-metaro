INSERT INTO tb_role (authority, title, title_url, parent, parent_url, activated)
SELECT 'ROLE_STEP_FLOW', 'Fluxo de etapas', '/step-flow', 'Geral', '/general', TRUE
WHERE NOT EXISTS (SELECT 1 FROM tb_role WHERE authority = 'ROLE_STEP_FLOW');

INSERT INTO tb_role (authority, title, parent, father_id, activated)
SELECT 'ROLE_STEP_FLOW_TOOL_ADMIN', 'Administrador da ferramenta', parent_role.parent, parent_role.id, TRUE
FROM tb_role parent_role
WHERE parent_role.authority = 'ROLE_STEP_FLOW'
  AND NOT EXISTS (SELECT 1 FROM tb_role WHERE authority = 'ROLE_STEP_FLOW_TOOL_ADMIN');

