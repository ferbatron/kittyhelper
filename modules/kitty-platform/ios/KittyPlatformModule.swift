import ExpoModulesCore
import Foundation

public class KittyPlatformModule: Module {
  public func definition() -> ModuleDefinition {
    Name("KittyPlatform")
    AsyncFunction("excludeFromBackup") { (path: String) -> Bool in
      var url = path.hasPrefix("file:") ? URL(string: path)! : URL(fileURLWithPath: path)
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try url.setResourceValues(values)
      return true
    }
  }
}
