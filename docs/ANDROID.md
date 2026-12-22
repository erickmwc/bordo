# Como gerar e instalar o Bordo no celular Android (APK direto)

Este guia foi escrito em português simples para você instalar o aplicativo **Bordo** direto no seu celular Android — sem precisar de Google Play Store e sem pagar nada.

---

## Jeito mais fácil: baixar o APK pronto pelo navegador (sem instalar nada no computador)

O repositório já tem uma automação no GitHub Actions que monta o arquivo `.apk` na nuvem e entrega pronto para baixar:

1. Abra o repositório **`erickmwc/bordo`** no GitHub pelo navegador (no computador ou no próprio celular).
2. Clique na aba **Actions** no topo da página.
3. No menu à esquerda, clique em **Gerar APK Android do Bordo**.
4. Clique no botão **Run workflow** (à direita), deixe selecionado **`debug`** (ele já vem pronto para instalar sem precisar criar chave) e clique no botão verde **Run workflow**.
5. Aguarde cerca de 3 a 5 minutos até aparecer o ícone verde de concluído.
6. Clique na execução concluída, role até a seção **Artifacts** no fim da página e clique em **`bordo-android-apk-debug`** para baixar o arquivo `.zip`.
7. Abra o `.zip` baixado e pegue o arquivo **`bordo-debug.apk`**.

---

## Como instalar o `.apk` no seu celular Android

1. Copie ou baixe o arquivo **`bordo-debug.apk`** (ou `bordo-release.apk`) no celular Android (pelo navegador, cabo USB, Google Drive ou WhatsApp para você mesmo).
2. Abra o aplicativo **Arquivos** (Meus Arquivos / Files) no celular e toque no arquivo `.apk`.
3. Se o Android mostrar o aviso de segurança *"Por segurança, seu telefone não tem permissão para instalar apps desconhecidos desta fonte"*:
   - Toque em **Configurações** e ative a chave **Permitir desta fonte**.
   - Volte uma tela e toque em **Instalar**.
4. Se o Google Play Protect perguntar se você confia no app (normal em aplicativos pessoais fora da Play Store), toque em **Mais detalhes** → **Instalar assim mesmo**.
5. Pronto! O ícone do **Bordo** aparecerá na tela inicial do seu celular.

---

## Como gerar o APK no seu próprio computador (opcional)

Se você tiver Node.js 22, pnpm, Java 21 e Android SDK instalados no computador:

```bash
# Gera APK pronto para instalar e testar (dist-android/bordo-debug.apk)
pnpm android:apk:debug
```

### Para gerar um APK de produção assinado (`release`)

As senhas e a chave (`keystore`) **nunca** devem ser salvas dentro do repositório Git. Para criar sua chave pessoal uma única vez fora do projeto:

```bash
keytool -genkeypair -v \
  -keystore ~/bordo-release.keystore \
  -alias bordo \
  -keyalg RSA -keysize 2048 -validity 10000
```

Depois, passe as 4 variáveis de ambiente ao rodar o comando:

```bash
export BORDO_KEYSTORE_PATH="$HOME/bordo-release.keystore"
export BORDO_KEYSTORE_PASS="sua-senha-do-keystore"
export BORDO_KEY_ALIAS="bordo"
export BORDO_KEY_PASS="sua-senha-da-chave"

pnpm android:apk
```

O arquivo final será salvo em `dist-android/bordo-release.apk`. Se quiser usar o modo `release` no GitHub Actions, cadastre nos *Repository Secrets* (`Settings → Secrets and variables → Actions`): `BORDO_KEYSTORE_BASE64`, `BORDO_KEYSTORE_PASS`, `BORDO_KEY_ALIAS` e `BORDO_KEY_PASS`.

---

## Roteiro rápido de teste de campo (antes de abril/2027)

Recomendamos fazer um passeio de teste de 45 minutos na sua cidade antes de embarcar:

1. Abra o **Bordo** no celular, crie uma viagem de teste ou carregue a demonstração **Bálcãs 2027** e abra a aba **Hoje**.
2. Ative o **Modo Avião** no celular (mantenha o GPS do celular ligado — o GPS funciona normalmente sem internet e sem chip!).
3. Toque em **Ligar rastreio GPS** e conceda as permissões de localização e notificação. Verifique se aparece a notificação fixa *"Bordo · Rastreio da viagem"* na barra do Android.
4. Caminhe até um café, parque ou shopping e fique parado lá por mais de **30 minutos**. Tire 2 ou 3 fotos com a câmera normal do celular (com marcação de local ligada na câmera).
5. Volte para o app, toque em **Pausar rastreio GPS** e depois em **Detectar passos**. O Bordo criará o Passo automaticamente.
6. Toque em **Importar fotos (EXIF)**, selecione as fotos tiradas na galeria e veja elas se encaixarem automaticamente no Passo, prontas para receber legenda de diário.
7. Aproveite para testar também:
   - O botão **Ir** (deve abrir a opção de navegar pelo **Organic Maps** ou **Google Maps**);
   - Um PDF ou imagem em **Documentos** com **Modo cartão de embarque** (o brilho da tela deve subir sozinho para 100% e voltar ao normal ao fechar).
