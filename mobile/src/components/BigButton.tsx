import { StyleSheet } from 'react-native';
import { sp } from '../theme/metrics';
import { UI } from '../theme/palette';
import { useColors } from '../theme/useColors';
import { Button } from './Button';
import { T } from './T';

interface BigButtonProps {
  title: string;
  text?: string;
  first?: boolean;
  testID?: string;
  onPress: () => void;
}

export function BigButton({ title, text, first = false, testID, onPress }: BigButtonProps) {
  const { ink } = useColors();
  return (
    <Button
      kind={first ? 'primary' : 'plain'}
      label={text ? `${title}. ${text}` : title}
      testID={testID}
      onPress={onPress}
      style={styles.big}
    >
      <T bold size={19} color={first ? UI.black : ink}>
        {title}
      </T>
      {text !== undefined && (
        <T size={13} end color={first ? '#333333' : UI.dim} style={styles.bigText}>
          {text}
        </T>
      )}
    </Button>
  );
}

const styles = StyleSheet.create({
  big: {
    minHeight: sp(62),
    paddingHorizontal: sp(16),
    marginBottom: sp(8),
    justifyContent: 'space-between',
  },
  bigText: { flex: 1 },
});
