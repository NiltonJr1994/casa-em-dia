# Casa em Dia (versão 0.7)

Feito por N. J. Softwares. Contato: contato@njsoftwares.com.br

"Casa em Dia" é um nome provisório. Antes de vender, pesquise a marca no INPI.

## Usar no seu computador (beta)
1. Instale o Node.js LTS (nodejs.org), se ainda não tiver.
2. Dê dois cliques em `INICIAR.bat`. Na primeira vez ele baixa o que falta, inclusive um Node.js atualizado que fica só nesta pasta (o do Windows não muda).
3. Abra http://localhost:8787 e crie a casa. Quem cria vira administrador.

No computador, só você acessa, e as notificações no celular não funcionam. Os moradores usam a versão de produção.

## Publicar em produção
Endereço: https://casaemdia.njsoftwares.com.br (o banco `casa-em-dia` já está criado e configurado).

1. Dê dois cliques em `PUBLICAR-PRODUCAO.bat`. Na primeira vez, o navegador abre para você entrar na Cloudflare e clicar em **Allow**.
2. Ele atualiza o banco, publica o app e cria o **código de instalação**, guardado no arquivo `.codigo-instalacao.txt` desta pasta.
3. Abra o endereço, digite o código e crie a casa. Quem cria vira administrador.

Para publicar uma versão nova depois, é só rodar o mesmo arquivo. Os dados não se perdem.

Se der erro falando em "account", é porque o seu login tem mais de uma conta: rode `npx wrangler whoami`, copie o Account ID e acrescente a linha `"account_id": "..."` no começo do `wrangler.jsonc`.

## Beta: só no seu computador
O beta não fica na internet. Ele é o que roda com o `INICIAR.bat`, em http://localhost:8787, com um banco próprio dentro da pasta do projeto (`.wrangler`).

O caminho de toda mudança: testar no beta local e, estando bom, rodar o `PUBLICAR-PRODUCAO.bat`. Os dados do beta nunca sobem para a produção.
No GitHub, a branch `beta` guarda o que está em teste e a `main` guarda o que está em produção.

**Não coloque o login da conta Cloudflare (Access) no app**: os moradores não conseguiriam entrar e as notificações falhariam.

## Segurança
O que o app já faz sozinho:
- **Novos cadastros só com aprovação.** A pessoa precisa do código da casa (Mais > Moradores) e só entra depois que um administrador aprovar.
- **Senhas:** guardadas embaralhadas; 5 erros seguidos bloqueiam aquele acesso por 15 minutos.
- **Limite por IP:** 10 tentativas de entrar ou pedir acesso por minuto e 600 pedidos gerais por minuto. Passou disso, o app responde "espere um minuto".
- **Pedidos de outros sites são recusados**, o tamanho de cada envio é limitado a 2 MB e a sessão fica em um cookie que nenhum script lê.
- **Endereços `workers.dev` desligados** em produção: só o endereço próprio responde.
- Os arquivos das telas não gastam a cota de pedidos da Cloudflare. Só a API gasta.

Ataques de volume (DDoS) contra o domínio são barrados pela própria rede da Cloudflare, sem custo. No plano grátis não há cobrança por tráfego: se a cota diária de pedidos acabar, o app fica fora do ar até as 21h de Brasília, mas não gera conta.

**Um reforço que vale fazer no painel da Cloudflare** (plano grátis permite uma regra):
1. Abra o domínio `njsoftwares.com.br` > Security > Security rules > Create rule > Rate limiting rule.
2. Expressão: `(http.host eq "casaemdia.njsoftwares.com.br" and starts_with(http.request.uri.path, "/api/"))`
3. Mesmo IP, 100 pedidos em 10 segundos, ação Block por 10 segundos.

Essa regra barra a enxurrada antes de ela chegar ao app. Ela vale só para este endereço, então não mexe nos outros produtos. **Não ligue o "Bot Fight Mode" por causa deste app:** ele vale para o domínio inteiro e pode atrapalhar o LocaBase e os outros sistemas.

## Primeira configuração
1. **Mais > Chaves Pix**: cadastre a chave que recebe. Faça um Pix de teste de valor baixo e confira o nome.
2. **Mais > Moradores**: crie um link de convite para cada pessoa (entra direto) ou passe o código da casa (cada um pede acesso e você aprova). Quem não usa celular pode ser cadastrado por você em "Cadastrar".
3. **Deixe dois administradores.** Se só houver um e ele esquecer a senha, só o e-mail automático (abaixo) resolve.
4. **Contas > Nova conta**: escolha "Todo mês, e o valor muda" para luz e água.
5. Em cada celular: **Mais > Lembretes e som > Ligar notificações**. No iPhone, instale antes pelo Safari (Compartilhar > Adicionar à Tela de Início).

## E-mail automático de nova senha (opcional)
Usa o Resend, com um domínio já verificado lá:
- `npx wrangler secret put RESEND_KEY --env producao`
- `npx wrangler secret put EMAIL_REMETENTE --env producao` (exemplo: `Casa em Dia <casa@njsoftwares.com.br>`)

Sem isso, "Esqueci minha senha" avisa o administrador, que manda o link pelo WhatsApp.

## Limites que você precisa conhecer
- **O Pix não se confirma sozinho.** A pessoa toca em "Já fiz o Pix" e o administrador confere no banco.
- **Som com o app fechado** é o da notificação do celular, no volume dele. O alarme alto só toca com o app aberto.
- **Anexos:** foto ou PDF de até 1,2 MB. As fotos são reduzidas sozinhas.
- **Feriados:** só os nacionais, Carnaval e Corpus Christi.
- **Senhas:** a proteção foi ajustada ao plano grátis da Cloudflare. Ao vender, use o plano pago e aumente `VOLTAS` em `src/seguranca.js`.
- **Bancos D1:** este projeto usa um banco por ambiente. O plano grátis tem limite por conta, veja quantos você já usa.

## O que entrou na versão 0.7
- **Notificações no aparelho:** quem já autorizou é registrado de novo toda vez que abre o app, então o aparelho não some mais da lista. Quem ainda não respondeu recebe um convite na tela de início (no máximo a cada 3 dias). Quem desligar em Mais > Lembretes e som continua desligado.
- O texto vai dentro da notificação, cifrado: o Google e a Apple entregam, mas não leem.
- O resultado do último envio fica em `aparelhos.ultimo_status` (201 = aceito; 404/410 = endereço vencido, o app troca sozinho; 0 = sem resposta).
- Banco: migração `0009_push_com_texto.sql`.

## O que entrou na versão 0.6.2
- **A divisão é conferida toda vez que alguém abre o início, as contas ou o Pix.** Conta "de todos" que não bate com quem mora na casa é acertada na hora, em dia ou vencida.
- **Editar conta:** salvar sempre refaz a divisão. Dá para incluir ou tirar pessoas mesmo com alguém já pago: quem pagou fica travado e o que falta é dividido entre os outros. O valor total só muda se ninguém pagou.
- Conta só de algumas pessoas mostra "Fora desta conta", com atalho para incluir.
- Acertos de cálculo: pagamento devolvido volta a dividir por igual; os lembretes usam o valor já conferido; trocar de "um valor para cada" para partes iguais funciona com as mesmas pessoas.
- **Contas que se repetem:** não aparecem mais em mês anterior ao da primeira conta, e excluir a única conta lançada para a repetição.
- Banco: migração `0008_acertos_das_contas_mensais.sql`.

## O que entrou na versão 0.6.1
- **Quem entra na casa divide todas as contas "de todos"**, inclusive as antigas e as atrasadas. Antes, conta vencida ou com alguém já pago ficava de fora.
- Se alguém já pagou (ou avisou que pagou) a sua parte, esse valor não muda: o que falta é dividido em partes iguais entre os outros, incluindo quem entrou.
- Contas com valores escolhidos à mão ("Um valor para cada pessoa") e contas de pessoas escolhidas não mudam.
- A conferência roda quando alguém entra ou sai, ao salvar Mais > Dados da casa e uma vez por dia.
- Sem mudança no banco.

## O que entrou na versão 0.6
- **Quantas pessoas dividem as contas** (Mais > Dados da casa): informe o total de pessoas da casa, mesmo que nem todas tenham cadastro. A divisão automática passa a usar esse número, então o Pix de cada um já sai com a parte certa. A parte de quem falta aparece na conta como "Faltam N pessoas se cadastrarem" e vai para a pessoa quando ela entrar, sem mudar o valor dos outros.
- Ao mudar esse número, as contas automáticas em que ninguém pagou são divididas de novo, inclusive as vencidas.
- Em branco (ou zero), continua dividindo só entre quem tem cadastro.
- **Chat cabe inteiro na tela:** a tela do chat ocupa exatamente a altura visível (barra de cima, conversa, campo de mensagem e menu), em qualquer aparelho, com o celular deitado, com letras grandes ou com o teclado aberto.
- **Notificação a cada mensagem do chat:** quem está com o app fechado recebe uma notificação por mensagem (antes era no máximo uma a cada 10 minutos). Quem está com o chat aberto não é notificado. As mensagens ocupam uma notificação só no celular, sempre com a última.
- Banco: migrações `0006_tamanho_da_casa.sql` e `0007_chat_visto.sql`.

## O que entrou na versão 0.5
- **Foto de perfil:** dá para escolher uma foto ao criar o acesso (pedido de acesso, link de convite, link de primeira senha e criação da casa) e trocar ou remover em Mais > Meu perfil. Ela aparece ao lado do nome para todos da casa; sem foto, ficam as iniciais. O app corta e reduz a foto antes de enviar (cerca de 10 KB).
- **Bolinha do nome 15% maior** em todas as telas.
- **Lembretes de pagamento (só o administrador):** em Mais > Lembretes de pagamento você escolhe se avisa no dia do salário, quantos dias antes do vencimento (7, 5, 3, 2, 1), no dia do vencimento, de quantos em quantos dias depois de vencer e se é uma ou duas vezes por dia. Os horários são fixos: 8h e 18h.
- Banco: migração `0005_foto_e_lembretes.sql` (aplicada sozinha pelo `INICIAR.bat` e pelo `PUBLICAR-PRODUCAO.bat`).

## O que entrou na versão 0.4
- **Campos de valor:** é só digitar os números; a vírgula e os pontos entram sozinhos.
- **Divisão automática:** a conta é dividida entre todos da casa. Se alguém entrar ou sair, as contas automáticas que ainda não venceram e que ninguém pagou são divididas de novo.
- **Centavos que sobram:** todos pagam o mesmo valor e a sobra fica com o último que pagar. O Pix sempre sai com 2 casas.
- **Link de convite:** em Mais > Moradores. Vale uma vez e por 7 dias; quem se cadastra por ele entra sem aprovação. Pelo código da casa, a aprovação continua.

## O que entrou na versão 0.3
- Pedido de acesso com código da casa e aprovação do administrador.
- Proteções contra tentativas de invasão e excesso de pedidos (veja Segurança).
- Créditos e contato em Mais > Sobre a plataforma.
- O chat busca mais devagar quando a conversa está parada.

## O que entrou na versão 0.2
- **Assumir a parte de alguém:** na tela da conta, "Eu pago esta parte". O Pix sai com a soma. Para ser sempre assim (um idoso, por exemplo), use Mais > Moradores > Editar > "Quem paga a parte desta pessoa".
- **Comprovante que avisa a casa:** ao tocar em "Já fiz o Pix", todos são avisados, o pagamento aparece no chat e qualquer morador abre o comprovante.
- **Chat da casa:** atualiza a cada 2,5 segundos, com emojis e citação de pagamento.
- **Períodos:** Mês, 3 meses, Ano ou datas escolhidas, com busca, em Contas, Gastos e Relatório.
- **Chaves Pix:** dá para editar, e o campo só aceita os caracteres do tipo escolhido.
- **Menu lateral:** o botão das três barrinhas recolhe e mostra.

Emojis: o chat usa os do próprio aparelho. Para trocar por um pacote de imagens, mude a função `desenho` em `public/js/nucleo/emoji.js`.

## Onde fica cada coisa
| Pasta | O que tem |
|---|---|
| `public/css/` | Visual. As cores ficam no começo de `base.css` |
| `public/js/app.js` | Liga cada endereço (#inicio, #contas...) à sua tela |
| `public/js/nucleo/` | Peças usadas por todas as telas: servidor, períodos, emojis, alarme, pagamento |
| `public/js/telas/` | Uma tela por arquivo: início, contas, chat, gastos, relatório... |
| `src/rotas/` | O que o servidor faz: contas e pagamentos, chat, gastos, moradores, acesso |
| `src/rotina.js` | Contas que se repetem e lembretes das 8h e 18h |
| `src/pix.js` | Código Pix e conferência das chaves |
| `src/protecao.js` | Limites por IP, origem e tamanho dos pedidos |
| `migrations/` | Estrutura do banco. Nunca edite um arquivo já usado: crie o próximo (0003...) |
| `testes/` | Teste automático. Rode com `TESTAR.bat` |

Usa a biblioteca qrcode-generator (licença MIT) em `public/js/libs/qrcode.js` e a fonte Figtree (licença OFL) em `public/fontes/`.
