-- Versão 0.7: notificação com o texto dentro (cifrado) e o resultado do último envio de cada aparelho.
ALTER TABLE aparelhos ADD COLUMN p256dh TEXT;          -- chaves do aparelho, para cifrar o texto (só ele consegue abrir)
ALTER TABLE aparelhos ADD COLUMN auth TEXT;
ALTER TABLE aparelhos ADD COLUMN ultimo_status INTEGER; -- resposta do Google/Apple no último envio (0 = sem resposta)
ALTER TABLE aparelhos ADD COLUMN ultimo_em TEXT;
