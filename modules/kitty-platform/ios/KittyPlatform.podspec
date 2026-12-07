require 'json'

Pod::Spec.new do |s|
  s.name = 'KittyPlatform'
  s.version = '1.0.0'
  s.summary = 'Local KittyHelper platform adapters'
  s.description = 'Backup exclusion and platform integration for KittyHelper.'
  s.author = 'KittyHelper'
  s.homepage = 'https://github.com/ferbatron/kittyhelper'
  s.license = { :type => 'UNLICENSED' }
  s.platforms = { :ios => '16.0' }
  s.source = { :git => 'https://github.com/ferbatron/kittyhelper.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.{h,m,mm,swift}'
  s.swift_version = '5.9'
end
