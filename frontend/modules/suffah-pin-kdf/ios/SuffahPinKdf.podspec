Pod::Spec.new do |s|
  s.name           = 'SuffahPinKdf'
  s.version        = '1.0.0'
  s.summary        = 'Local Expo module for non-blocking native PBKDF2-HMAC-SHA256 PIN key derivation'
  s.description    = 'Executes PBKDF2-HMAC-SHA256 off the JS and UI threads via CommonCrypto.'
  s.license        = 'Proprietary'
  s.author         = 'Madrasatu-s-Salikat Lil Banat'
  s.homepage       = 'https://suffah.nooreharam.com'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
  s.source_files = "**/*.{h,m,swift}"
end
