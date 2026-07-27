import { google } from "googleapis"
import dotenv from "dotenv"

dotenv.config()

// Función de normalización (igual que en bot.js)
function normalizePhoneNumber(raw) {
    if (!raw) return null
    
    // Remover TODOS los caracteres no numéricos
    let clean = raw.toString().replace(/\D/g, "")
    
    if (!clean || clean.length === 0) {
        console.log(`⚠️ Número vacío: "${raw}"`)
        return null
    }
    
    // Si empieza con 51 (código Perú), removerlo
    if (clean.startsWith("51") && clean.length > 9) {
        clean = clean.substring(2)
        console.log(`🇵🇪 Removido código país: ${raw} → ${clean}`)
    }
    
    // Si tiene más de 9 dígitos, tomar los últimos 9
    if (clean.length > 9) {
        clean = clean.slice(-9)
        console.log(`✂️ Ajustado: ${clean}`)
    }
    
    // Validar longitud mínima
    if (clean.length < 7) {
        console.log(`❌ Muy corto: "${clean}"`)
        return null
    }
    
    return clean
}

async function testFormato() {
    console.log("\n🧪 PRUEBA DE FORMATO DE NÚMEROS")
    console.log("=" .repeat(50))
    
    // Casos de prueba
    const testCases = [
        "p:+51989975031",
        "+51989975031",
        "51989975031",
        "989975031",
        "901412519",
        "51901412519",
        "p:+51906770397",
        "51906770397",
    ]
    
    console.log("\n📋 Probando diferentes formatos:")
    testCases.forEach(raw => {
        console.log(`\nEntrada: "${raw}"`)
        const normalized = normalizePhoneNumber(raw)
        console.log(`Salida:  "${normalized}"`)
    })
    
    console.log("\n" + "=".repeat(50))
    
    // Probar escritura en Google Sheets
    try {
        const auth = new google.auth.GoogleAuth({
            keyFile: "./credentials.json",
            scopes: ["https://www.googleapis.com/auth/spreadsheets"]
        })
        
        const sheets = google.sheets({ version: "v4", auth })
        const spreadsheetId = process.env.MASTER_SHEET_ID
        
        console.log("\n📊 Probando escritura en Google Sheets...")
        console.log(`Sheet ID: ${spreadsheetId}`)
        
        // Normalizar el número antes de guardar
        const testPhone = "p:+51989975031"
        const normalized = normalizePhoneNumber(testPhone)
        
        const testRow = [
            new Date().toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" }),
            normalized,  // ✅ NÚMERO LIMPIO
            "Test Usuario",
            "Test Asesor",
            "WhatsApp"
        ]
        
        console.log(`\n💾 Datos a guardar:`)
        console.log(`   Fecha: ${testRow[0]}`)
        console.log(`   Número: ${testRow[1]}`)
        console.log(`   Nombre: ${testRow[2]}`)
        console.log(`   Asesor: ${testRow[3]}`)
        console.log(`   Fuente: ${testRow[4]}`)
        
        await sheets.spreadsheets.values.append({
            spreadsheetId,
            range: "Sheet1!A:F",
            valueInputOption: "RAW",
            requestBody: {
                values: [testRow]
            }
        })
        
        console.log(`\n✅ ¡Fila de prueba guardada exitosamente!`)
        console.log(`   Verifica que el número se vea como: ${normalized}`)
        console.log(`   (SIN "p:" ni "+51")`)
        
    } catch (error) {
        console.error(`\n❌ Error en la prueba:`, error.message)
    }
}

console.log("🚀 Iniciando prueba de formato...")
testFormato()
