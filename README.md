# 🤖 Bot WhatsApp — Repartición Automática de Leads a Vendedores

Bot de WhatsApp que **captura automáticamente** los mensajes entrantes, los registra como leads y los **distribuye inteligentemente** entre un equipo de vendedores, guardando todo en **Google Sheets** en tiempo real.

---

## 📋 Tabla de Contenidos

- [¿Qué hace el bot?](#qué-hace-el-bot)
- [Arquitectura del sistema](#arquitectura-del-sistema)
- [Tecnologías utilizadas](#tecnologías-utilizadas)
- [Flujo de asignación de leads](#flujo-de-asignación-de-leads)
- [Instalación y configuración](#instalación-y-configuración)
- [Variables de entorno](#variables-de-entorno)
- [Google Sheets — Estructura esperada](#google-sheets--estructura-esperada)
- [Panel de Control Web](#panel-de-control-web)
- [API REST interna](#api-rest-interna)
- [Despliegue en producción](#despliegue-en-producción)

---

## ¿Qué hace el bot?

1. Se conecta a WhatsApp mediante **código QR** (sin SIM física en el servidor).
2. Escucha **cada mensaje privado entrante** al número conectado.
3. Extrae el número de teléfono y el nombre del contacto.
4. Aplica la **lógica de asignación inteligente** para determinar a qué vendedor le corresponde el lead.
5. Registra la información en dos hojas de Google Sheets:
   - **Hoja Maestra**: registro centralizado de todos los leads.
   - **Hoja individual del vendedor**: su propia lista de clientes asignados.
6. Notifica en tiempo real al **Panel de Control Web** vía WebSocket.

---

## Arquitectura del sistema

```
WhatsApp (usuario)
        │
        ▼
┌───────────────────────────────┐
│  Bot  (Baileys + Node.js)     │  ← Se conecta vía QR, escucha mensajes entrantes
│                               │
│  ┌─────────────────────────┐  │
│  │  Lógica Round-Robin     │  │  ← Distribuye leads con historial por cliente
│  └─────────────────────────┘  │
│                               │
│  ┌─────────────────────────┐  │
│  │  API REST (Express)     │  │  ← Gestión de vendedores desde el panel
│  └─────────────────────────┘  │
│                               │
│  ┌─────────────────────────┐  │
│  │  WebSocket (Socket.IO)  │  │  ← Actualizaciones en tiempo real al panel
│  └─────────────────────────┘  │
└───────────────────────────────┘
        │                   │
        ▼                   ▼
 Google Sheets         Panel Web
 (Hoja Maestra +      (panel.html)
  Hojas Vendedores)
```

---

## Tecnologías utilizadas

| Tecnología | Versión | Función |
|---|---|---|
| **Node.js** | ≥ 18 | Runtime del servidor |
| **@whiskeysockets/baileys** | ^6.6.0 | Conexión a WhatsApp Web mediante WebSocket |
| **Express** | ^4.18.2 | Servidor HTTP y API REST |
| **Socket.IO** | ^4.7.5 | Comunicación en tiempo real (panel → bot) |
| **googleapis** | ^126.0.1 | API de Google Sheets para registrar leads |
| **qrcode** | ^1.5.3 | Genera imagen del QR en el panel web |
| **qrcode-terminal** | ^0.12.0 | Muestra QR en la terminal como fallback |
| **pino** | ^8.17.2 | Logger de bajo nivel (silenciado en producción) |
| **dotenv** | ^16.3.1 | Gestión de variables de entorno |

---

## Flujo de asignación de leads

El bot aplica una lógica de **round-robin con memoria de historial por cliente**:

```
Llega mensaje nuevo
        │
        ▼
¿El número ya tiene historial?
        │
   NO ──┼── SÍ ──► ¿El último vendedor está disponible? ──► SÍ ──► Asignar mismo vendedor
        │                       │
        │                      NO
        │                       │
        │              ¿Ya tuvo 2 vendedores?
        │                 SÍ │       NO │
        │                    ▼          ▼
        │           ¿Alguno          Asignar
        │           disponible?      segundo
        │           SÍ │   NO │     vendedor
        │              │    NULL      nuevo
        │         Reasignar
        │
        ▼ (cliente nuevo)
  Round-Robin entre vendedores
  activos y en horario
```

### Reglas de asignación

| Situación | Comportamiento |
|---|---|
| Cliente **nuevo** | Se asigna el siguiente vendedor disponible (round-robin) |
| Cliente con **1 vendedor previo** y está disponible | Se reasigna al mismo vendedor |
| Cliente con **1 vendedor previo** no disponible | Se asigna un **segundo** vendedor distinto |
| Cliente con **2 vendedores** asignados | Solo se asigna si uno de los dos está disponible |
| Cliente con **2 vendedores** ambos no disponibles | No se procesa (retorna `null`) |

### Horarios de vendedores

Los vendedores tienen dos tipos de disponibilidad:
- **`24/7`**: Siempre disponibles.
- **`HH:MM-HH:MM`**: Activos solo en ese rango horario (zona `America/Lima`).

---

## Instalación y configuración

### Requisitos previos

- Node.js 18 o superior
- Una cuenta de Google Cloud con la **API de Google Sheets habilitada**
- Un archivo de credenciales de servicio (`credentials.json`)
- Un número de WhatsApp disponible para escanear el QR

### Pasos

```bash
# 1. Clonar el repositorio
git clone https://github.com/Joshua-LP/Bot---Reparticion-de-leads-a-Vendedores.git
cd Bot---Reparticion-de-leads-a-Vendedores

# 2. Instalar dependencias
npm install

# 3. Crear el archivo de variables de entorno
cp .env.example .env
# Editar .env con los IDs de tus hojas de Google Sheets

# 4. Colocar las credenciales de Google
# Poner el archivo credentials.json en la raíz del proyecto

# 5. Iniciar el bot
npm start
```

Luego abrir **http://localhost:8000** y escanear el código QR con WhatsApp.

---

## Variables de entorno

Crear un archivo `.env` en la raíz basado en `.env.example`:

```env
# ID de la hoja de Google Sheets maestra (todos los leads van aquí)
MASTER_SHEET_ID=tu_id_de_hoja_maestra

# IDs de las hojas individuales de cada vendedor
SELLER_VILMA_SHEET_ID=id_hoja_vilma
SELLER_CINTHYA_SHEET_ID=id_hoja_cinthya
SELLER_MAGALY_SHEET_ID=id_hoja_magaly
SELLER_LAURA_SHEET_ID=id_hoja_laura
SELLER_CARLOS_SHEET_ID=id_hoja_carlos
SELLER_VIDAL_SHEET_ID=id_hoja_vidal
SELLER_JUAN_SHEET_ID=id_hoja_juan

# Puerto del servidor web (opcional, por defecto 8000)
PORT=8000

# Solo en producción: credenciales como JSON en variable de entorno
# GOOGLE_CREDENTIALS={"type":"service_account",...}
```

> **Nota de seguridad:** El archivo `.env` y `credentials.json` están en `.gitignore` y **nunca deben subirse al repositorio**.

---

## Google Sheets — Estructura esperada

### Hoja Maestra

| A — Fecha | B — Teléfono | C — Nombre | D — Vendedor | E — Fuente |
|---|---|---|---|---|
| 06/03/2026 | 987654321 | Juan Pérez | Vilma | WhatsApp |

### Hoja individual del vendedor

| A — Fecha | B — Teléfono | C — Nombre | D — Fuente | E — (vacío) | F — Nota |
|---|---|---|---|---|---|
| 06/03/2026 | 987654321 | Juan Pérez | WhatsApp | | Se contactó WhatsApp |

---

## Panel de Control Web

Disponible en **http://localhost:PORT** al iniciar el bot.

### Funcionalidades

- **Código QR en vivo**: se actualiza automáticamente vía WebSocket cuando se genera un nuevo QR.
- **Estado de conexión**: muestra si el bot está conectado o esperando.
- **Gestión de vendedores**: activar/desactivar cada vendedor con un botón; los cambios se persisten en `sellers-state.json`.
- **Indicador de horario**: muestra si cada vendedor está dentro de su horario activo.
- **Reset de autenticación**: borra la sesión de WhatsApp para volver a escanear el QR.

---

## API REST interna

| Método | Endpoint | Descripción |
|---|---|---|
| `GET` | `/api/sellers` | Lista todos los vendedores con su estado |
| `POST` | `/api/sellers/toggle` | Activa o desactiva un vendedor por nombre |
| `POST` | `/api/reset-auth` | Elimina la sesión de WhatsApp y reinicia el bot |
| `GET` | `/` | Sirve el panel de control (`panel.html`) |

---

## Despliegue en producción

El bot puede desplegarse en cualquier servidor Linux (EC2, VPS, etc.):

```bash
# Usando PM2 para mantener el proceso activo
npm install -g pm2
pm2 start bot.js --name "bot-leads"
pm2 save
pm2 startup
```

Para entornos cloud sin sistema de archivos persistente (Render, Railway, etc.), usar la variable `GOOGLE_CREDENTIALS` en lugar del archivo `credentials.json`.

---

## Estructura del proyecto

```
bot-leads/
├── bot.js                   # Lógica principal del bot
├── panel.html               # Panel de control web (UI)
├── package.json             # Dependencias y scripts
├── .env.example             # Plantilla de variables de entorno
├── .gitignore               # Archivos excluidos del repositorio
├── sellers-state.json       # Estado persistente de vendedores (generado automáticamente)
├── customer-sellers.json    # Historial de asignaciones (generado automáticamente)
└── auth/                    # Sesión de WhatsApp (generado automáticamente, ignorado por git)
```

---

## Licencia

ISC
