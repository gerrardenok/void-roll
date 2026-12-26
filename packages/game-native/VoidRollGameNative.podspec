require "json"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))

Pod::Spec.new do |s|
  s.name = "VoidRollGameNative"
  s.version = package["version"]
  s.summary = package["description"]
  s.homepage = "https://github.com/gerrardenok/void-roll"
  s.license = package["license"]
  s.author = "Mikhail Vataleu"
  s.platforms = { :ios => min_ios_version_supported }
  s.source = { :git => "https://github.com/gerrardenok/void-roll.git", :tag => s.version.to_s }
  s.source_files = "ios/**/*.{h,m,mm}", "cpp/**/*.{h,cpp}"
  s.private_header_files = "ios/**/*.h", "cpp/**/*.h"
  s.frameworks = "CoreMotion", "GameKit", "Metal", "QuartzCore", "UIKit"
  s.pod_target_xcconfig = {
    "CLANG_CXX_LANGUAGE_STANDARD" => "c++20",
    # The renderer is too slow for 60 fps without optimization, even in debug builds.
    "GCC_OPTIMIZATION_LEVEL" => "2",
    "GCC_PREPROCESSOR_DEFINITIONS" => "$(inherited) SOKOL_METAL=1",
  }
  install_modules_dependencies(s)
end
