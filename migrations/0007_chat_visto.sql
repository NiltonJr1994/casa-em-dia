-- Versão 0.6: guarda quando a pessoa estava com o chat aberto, para não mandar notificação de mensagem que ela já está vendo.
ALTER TABLE chat_lido ADD COLUMN visto_em INTEGER NOT NULL DEFAULT 0;
