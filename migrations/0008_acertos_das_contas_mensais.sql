-- Versão 0.6.2: acertos nas contas que se repetem.

-- Conta mensal não existe antes do primeiro mês dela. Tira (sem apagar do banco) as cobranças sem valor
-- que a rotina criou em um mês anterior ao da primeira conta.
UPDATE contas SET excluida = 1
WHERE excluida = 0 AND valor IS NULL AND fixa_id IS NOT NULL
  AND mes < (SELECT p.mes FROM contas p WHERE p.fixa_id = contas.fixa_id ORDER BY p.id LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM cotas q WHERE q.conta_id = contas.id);

-- Repetição cuja única conta foi excluída não deve continuar gerando contas novas.
UPDATE contas_fixas SET ativo = 0
WHERE ativo = 1 AND NOT EXISTS (SELECT 1 FROM contas c WHERE c.fixa_id = contas_fixas.id AND c.excluida = 0);
