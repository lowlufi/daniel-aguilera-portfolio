import UIKit

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let escena = scene as? UIWindowScene else { return }
        #if targetEnvironment(macCatalyst)
        // On the Mac: no title text or toolbar over the game, and a 16:9 minimum size.
        escena.titlebar?.titleVisibility = .hidden
        escena.titlebar?.toolbar = nil
        escena.sizeRestrictions?.minimumSize = CGSize(width: 960, height: 540)
        #endif
        let ventana = UIWindow(windowScene: escena)
        ventana.backgroundColor = JuegoViewController.fondo
        ventana.rootViewController = JuegoViewController()
        ventana.makeKeyAndVisible()
        window = ventana
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        // The screen must not dim or lock in the middle of a dogfight.
        UIApplication.shared.isIdleTimerDisabled = true
    }

    func sceneWillResignActive(_ scene: UIScene) {
        UIApplication.shared.isIdleTimerDisabled = false
        // The page pauses itself on visibilitychange; this also saves a copy of the game.
        (window?.rootViewController as? JuegoViewController)?.respaldar()
    }
}
