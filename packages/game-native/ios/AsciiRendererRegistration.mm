#import <Foundation/Foundation.h>

#import <ReactCommon/CxxTurboModuleUtils.h>

#import "AsciiRendererModule.h"

@interface VRAsciiRendererRegistration : NSObject
@end

@implementation VRAsciiRendererRegistration

+ (void)load
{
  facebook::react::registerCxxModuleToGlobalModuleMap(
      std::string(facebook::react::AsciiRendererModule::kModuleName),
      [](std::shared_ptr<facebook::react::CallInvoker> jsInvoker) {
        return std::make_shared<facebook::react::AsciiRendererModule>(jsInvoker);
      });
}

@end
