# Casa em Dia

Contas compartilhadas da casa, sem ninguém esquecer de pagar. Um produto da **[N. J. Softwares](https://njsoftwares.com.br)**.

- **Divisão das contas:** luz, água, internet e o que mais a casa dividir, em partes iguais ou diferentes.
- **Pix:** cada morador paga a sua parte com Pix copia e cola ou QR Code, direto para a chave da casa.
- **Assumir a parte de alguém:** um morador pode pagar por outro, uma vez ou sempre.
- **Comprovantes e chat:** quem paga avisa a casa toda, com o comprovante, e a conversa fica no chat.
- **Lembretes:** no dia do salário de cada um, antes do vencimento e enquanto houver atraso.
- **Gastos pessoais e da empresa**, com relatório por período.
- **Acesso controlado:** novos moradores pedem acesso e um administrador aprova.

Em uso: https://casaemdia.njsoftwares.com.br

## Como é feito

Cloudflare Workers e banco D1, com as telas em HTML, CSS e JavaScript puro. Instala no celular como aplicativo (PWA).

| Pasta | O que tem |
|---|---|
| `public/` | As telas (`css`, `js/nucleo`, `js/telas`) |
| `src/` | O servidor: rotas, lembretes, Pix e proteções |
| `migrations/` | A estrutura do banco |
| `testes/` | Teste automático do servidor |

O passo a passo para rodar, publicar e proteger está em [LEIA-ME.md](LEIA-ME.md).

## Segurança

Encontrou uma falha? Escreva para **contato@njsoftwares.com.br** antes de divulgar.

## Créditos e contato

Desenvolvido por **N. J. Softwares**, de São Pedro da Aldeia, RJ.
Contato: **contato@njsoftwares.com.br**

© 2026 N. J. Softwares. Todos os direitos reservados. Veja [LICENSE](LICENSE).
