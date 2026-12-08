import { useId, useRef, type Ref } from 'react';
import { InputAccessoryView, Keyboard, Platform, Pressable, TextInput, Text, View, StyleSheet, type TextInputProps } from 'react-native';
import { colors, spacing, radius } from '../constants/theme';

type Props = TextInputProps & {
  error?: string | null;
  // Shown above the box, so it stays once something is typed (the placeholder
  // disappears). Tapping it focuses the box.
  label?: string;
  hint?: string; // a short line under the label, like "At least 8 characters"
  ref?: Ref<TextInput>;
};

// iPhone keyboards for numbers and for several lines have no key that closes
// them (owner, 2026-12-08: "I need to tap a blank area"). So they get a Done
// bar on top: number pads use iOS's own (React Native adds it once a return
// key type is set), several lines get ours. Android has its Back button.
const NUMBER_PADS = new Set(['number-pad', 'decimal-pad', 'phone-pad', 'numeric']);

export function TextField({ style, error, label, hint, ref, ...props }: Props) {
  const input = useRef<TextInput | null>(null);
  const doneId = useId();
  const ios = Platform.OS === 'ios';
  const doneBar = ios && !!props.multiline;
  const returnKeyType = props.returnKeyType ?? (ios && NUMBER_PADS.has(props.keyboardType ?? '') ? 'done' : undefined);
  const setRef = (node: TextInput | null) => {
    input.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) (ref as { current: TextInput | null }).current = node;
  };
  return (
    <View style={styles.wrap}>
      {label ? (
        <Text style={styles.label} onPress={() => input.current?.focus()} accessible={false}>
          {label}
        </Text>
      ) : null}
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      <TextInput
        ref={setRef}
        style={[styles.input, style]}
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={props.accessibilityLabel ?? label}
        {...props}
        returnKeyType={returnKeyType}
        inputAccessoryViewID={doneBar ? doneId : props.inputAccessoryViewID}
      />
      {doneBar ? (
        <InputAccessoryView nativeID={doneId}>
          <View style={styles.doneBar}>
            <Pressable onPress={() => Keyboard.dismiss()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close the keyboard">
              <Text style={styles.doneText}>Done</Text>
            </Pressable>
          </View>
        </InputAccessoryView>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.md + spacing.xs },
  label: { fontSize: 13, fontWeight: '600', color: colors.text, marginBottom: spacing.xs },
  hint: { fontSize: 12, color: colors.textMuted, marginTop: -2, marginBottom: spacing.xs },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingVertical: 15,
    paddingHorizontal: 14,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  error: { color: colors.danger, fontSize: 12, marginTop: spacing.xs },
  doneBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  doneText: { fontSize: 16, fontWeight: '600', color: colors.primary },
});
