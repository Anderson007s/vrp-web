# 🎮 VRP Web Installer (Meta Quest)

Interface web para download e instalação de jogos VR no Meta Quest via ADB.

---

## 🧠 O que é isso?

O VRP Web Installer é um sistema local que permite:

- 📥 Baixar jogos VR diretamente
- 📦 Extrair automaticamente arquivos `.7z`
- 📲 Instalar APK no Meta Quest
- 📂 Enviar arquivos OBB automaticamente
- 🔌 Conectar via ADB (Wi-Fi)
- 🎮 Interface web

---

## 🥽 Compatível com

- Meta Quest 2
- Meta Quest 3
- Meta Quest Pro

---

## ⚙️ Requisitos

### No Termux / Linux:

```bash
pkg install nodejs git rclone p7zip android-tools
```


📦 Instalar dependências do projeto:

```Bash
npm init -y
npm install express
```

### 🚀 Como rodar o servidor

# 1. Clonar o projeto

```bash
git clone https://github.com/Anderson007s/vrp-web.git
cd vrp-web
```

# 2. Iniciar o servidor

```bash
node server.js
```

### Se tudo estiver correto:

🔥 http://localhost:3000
📥 Atualizando meta...
✅ meta pronto


## 🌐 Como acessar o servidor

📱 No mesmo celular (Termux)

Abra no navegador:

```bash
http://localhost:3000
```

📡 Em outro dispositivo (Meta Quest):

http://SEU_IP:3000

Exemplo:

http://192.168.0.105:3000



## 📜 Licença

Este projeto está sob a licença MIT.
