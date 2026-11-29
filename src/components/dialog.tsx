import { Modal, Pressable, Text, View } from "react-native";
import type { DialogProps } from "../types/components";
import { APP_DIALOG } from "../styles/components/style";
import { useTheme } from "./theme-provider";

export default function AppDialog(props: DialogProps) {
    const { backdrop, container, description, actions, button, cancelText, acceptText } = APP_DIALOG;
    const { acceptDisabled, children, onAccept, onCancel, title, visible } = props;
    const { theme } = useTheme();

    return (
        <Modal animationType="fade" transparent visible={visible} onRequestClose={onCancel ?? onAccept}>
            <View style={backdrop}>
                <View style={[container, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                    {title ? <Text style={[description, { color: theme.text }]}>{title}</Text> : null}
                    {children}
                    <View style={actions}>
                        {onCancel && (
                            <Pressable style={button} onPress={onCancel}>
                                <Text style={[cancelText, { color: theme.danger }]}>Cancelar</Text>
                            </Pressable>
                        )}
                        <Pressable
                            style={button}
                            onPress={onAccept}
                            disabled={acceptDisabled}
                            accessibilityState={{ disabled: !!acceptDisabled }}
                        >
                            <Text style={[acceptText, { color: theme.accent }]}>Aceptar</Text>
                        </Pressable>
                    </View>
                </View>
            </View>
        </Modal>
    );
}
