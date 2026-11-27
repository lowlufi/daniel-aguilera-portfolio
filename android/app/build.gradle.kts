import java.util.Properties

plugins {
    id("com.android.application")
}

/*
 * Release signing lives outside the repo. The properties file holds storeFile,
 * storePassword, keyAlias and keyPassword; its path can be overridden with the
 * ESCUADRON_KEYSTORE_PROPERTIES environment variable.
 */
val firmaFile = file(
    System.getenv("ESCUADRON_KEYSTORE_PROPERTIES")
        ?: "${System.getProperty("user.home")}/.android/escuadron-dui-keystore.properties"
)
val firma = Properties().apply { if (firmaFile.isFile) firmaFile.inputStream().use { load(it) } }
val hayFirma = firma.getProperty("storeFile") != null

/*
 * Google Play rejects a versionCode it has already seen, so every upload needs a
 * higher one: ESCUADRON_VERSION_CODE=5 ESCUADRON_VERSION_NAME=1.4 (build-apk.mjs
 * sets them from --version-code / --version-name). The fallbacks keep a plain
 * local build working.
 */
val codigoVersion = (System.getenv("ESCUADRON_VERSION_CODE")?.takeIf { it.isNotBlank() } ?: "8").toIntOrNull()
    ?: throw GradleException("ESCUADRON_VERSION_CODE debe ser un número entero")
val nombreVersion = System.getenv("ESCUADRON_VERSION_NAME")?.takeIf { it.isNotBlank() } ?: "1.6.1"

android {
    namespace = "cl.danieleduardo.escuadrondui"
    compileSdk = 36

    defaultConfig {
        applicationId = "cl.danieleduardo.escuadrondui"
        minSdk = 24
        targetSdk = 36
        versionCode = codigoVersion
        versionName = nombreVersion
    }

    signingConfigs {
        if (firma.getProperty("storeFile") != null) {
            create("release") {
                storeFile = file(firma.getProperty("storeFile"))
                storePassword = firma.getProperty("storePassword")
                keyAlias = firma.getProperty("keyAlias")
                keyPassword = firma.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.findByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    androidResources {
        // Already-compressed game files are stored as-is so they can be read without inflating.
        noCompress += listOf("mp3", "woff2", "png", "webp")
    }

    packaging {
        resources.excludes += listOf("META-INF/*.version", "kotlin/**", "DebugProbesKt.bin")
    }

    bundle {
        // One language and one set of art for every phone: nothing worth splitting, and
        // the game must be complete offline right after the install.
        language { enableSplit = false }
        density { enableSplit = false }
    }
}

/*
 * Without the signing file Gradle still writes app-release.aab (and an unsigned APK)
 * under the usual name. Stop before that: an unsigned bundle is useless for Play.
 */
gradle.taskGraph.whenReady {
    val release = allTasks.filter { it.project == project }.map { it.name }.firstOrNull {
        (it.startsWith("assemble") || it.startsWith("bundle") || it.startsWith("package") || it.startsWith("sign")) &&
            it.endsWith("Release")
    }
    if (release != null && !hayFirma) {
        throw GradleException(
            "Falta la firma de release para «$release»: no existe ${firmaFile.path} o no define storeFile. " +
                "Indica otra ruta con ESCUADRON_KEYSTORE_PROPERTIES."
        )
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.activity:activity:1.11.0")
    implementation("androidx.webkit:webkit:1.15.0")
}
