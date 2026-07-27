import { google } from "googleapis"
import dotenv from "dotenv"

dotenv.config()

// Configurar autenticación de Google Sheets
const auth = new google.auth.GoogleAuth({
    keyFile: "credentials.json",
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
})

const sheets = google.sheets({ version: "v4", auth })

// Función para normalizar teléfono (igual que en bot.js)
function normalizePhoneNumber(raw) {
    if (!raw) return null
    let clean = raw.toString().replace(/\D/g, "")
    if (!clean || clean.length === 0) return null
    if (clean.startsWith("51") && clean.length > 9) {
        clean = clean.substring(2)
    }
    if (clean.length > 9) {
        clean = clean.slice(-9)
    }
    if (clean.length < 7) return null
    return clean
}

// Función para guardar en Google Sheets
async function appendRow(sheetId, values) {
    try {
        console.log(`📊 Guardando en hoja: ${sheetId.substring(0, 15)}...`)
        console.log(`   Datos: ${JSON.stringify(values)}`)
        
        await sheets.spreadsheets.values.append({
            spreadsheetId: sheetId,
            range: "A:F",
            valueInputOption: "RAW",
            requestBody: { values: [values] }
        })
        console.log(`   ✅ Guardado exitoso`)
        return true
    } catch (error) {
        console.error(`   ❌ Error: ${error.message}`)
        return false
    }
}

// Test principal
async function testLead() {
    console.log("\n🧪 INICIANDO PRUEBA DE LEAD")
    console.log("=" .repeat(50))
    
    // Datos de prueba
    const testPhone = "51989975031" // Teléfono con código de país
    const testName = "Cliente Prueba"
    const testSeller = "Vilma"
    const testDate = new Date().toLocaleDateString("es-PE", {
        day: "2-digit", 
        month: "2-digit", 
        year: "numeric"
    })
    
    console.log(`\n📱 Datos de prueba:`)
    console.log(`   Teléfono RAW: ${testPhone}`)
    console.log(`   Nombre: ${testName}`)
    console.log(`   Vendedor: ${testSeller}`)
    console.log(`   Fecha: ${testDate}`)
    
    // Normalizar teléfono
    const normalizedPhone = normalizePhoneNumber(testPhone)
    console.log(`\n🔄 Normalización:`)
    console.log(`   Antes: ${testPhone}`)
    console.log(`   Después: ${normalizedPhone}`)
    
    if (!normalizedPhone) {
        console.error(`\n❌ ERROR: No se pudo normalizar el teléfono`)
        return
    }
    
    // Verificar variables de entorno
    console.log(`\n🔍 Verificando configuración:`)
    console.log(`   MASTER_SHEET_ID: ${process.env.MASTER_SHEET_ID ? '✅' : '❌'}`)
    console.log(`   SELLER_VILMA_SHEET_ID: ${process.env.SELLER_VILMA_SHEET_ID ? '✅' : '❌'}`)
    
    if (!process.env.MASTER_SHEET_ID || !process.env.SELLER_VILMA_SHEET_ID) {
        console.error(`\n❌ ERROR: Faltan variables de entorno`)
        return
    }
    
    // Intentar guardar en tabla MAESTRA
    console.log(`\n💾 Guardando en TABLA MAESTRA...`)
    const masterSuccess = await appendRow(
        process.env.MASTER_SHEET_ID, 
        [testDate, normalizedPhone, testName, testSeller, "WhatsApp (TEST)"]
    )
    
    if (!masterSuccess) {
        console.error(`\n❌ FALLO al guardar en tabla maestra`)
        return
    }
    
    // Intentar guardar en tabla de Vilma
    console.log(`\n💾 Guardando en TABLA DE VILMA...`)
    const sellerSuccess = await appendRow(
        process.env.SELLER_VILMA_SHEET_ID,
        [testDate, normalizedPhone, testName, "WhatsApp (TEST)", "", "Se contacto WhatsApp - PRUEBA"]
    )
    
    if (!sellerSuccess) {
        console.error(`\n❌ FALLO al guardar en tabla de Vilma`)
        return
    }
    
    console.log(`\n${"=".repeat(50)}`)
    console.log(`✅✅✅ PRUEBA COMPLETADA EXITOSAMENTE ✅✅✅`)
    console.log(`${"=".repeat(50)}`)
    console.log(`\n📋 Verifica las siguientes hojas:`)
    console.log(`   1. Tabla Maestra: https://docs.google.com/spreadsheets/d/${process.env.MASTER_SHEET_ID}`)
    console.log(`   2. Tabla Vilma: https://docs.google.com/spreadsheets/d/${process.env.SELLER_VILMA_SHEET_ID}`)
    console.log(`\n🔍 Busca la fila con el teléfono: ${normalizedPhone}`)
    console.log(`   Nombre: "${testName}"`)
    console.log(`   Fuente: "WhatsApp (TEST)"`)
    console.log(`\n`)
}

// Ejecutar test
testLead().catch(error => {
    console.error("\n❌ ERROR EN LA PRUEBA:")
    console.error(error)
    process.exit(1)
})
