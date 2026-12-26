import { codegenNativeComponent } from 'react-native';
import type { ViewProps } from 'react-native';

// The generator of native code reads only an interface here.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface NativeProps extends ViewProps {}

/** Shows the 3D scene. What it draws comes from asciiRenderer.drawScene. */
export default codegenNativeComponent<NativeProps>('VoidRollSceneView');
