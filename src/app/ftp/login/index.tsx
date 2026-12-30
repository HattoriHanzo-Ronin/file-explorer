import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useAppContext } from "../../../components/app-context-provider";
import { useOperationContext } from "../../../components/operation-provider";
import type { ApiValidationErrorDetail } from "../../../types/api-error";
import type { FtpStackParamList } from "../../../types/navigation";
import LOGIN_STYLES from "../../../styles/app/ftp/style";
import { COMMON_STYLES } from "../../../styles/style";
import { useTheme } from "../../../components/theme-provider";

function getValidationMessage(details: ApiValidationErrorDetail[] | undefined, field: string): string {
    return details?.find(({ field: detailField }) => detailField === field)?.message ?? "";
}

export default function Login() {
    const { isAuthenticated } = useAppContext();
    const { authManager } = useOperationContext();
    const { mode, theme } = useTheme();
    const common = COMMON_STYLES[mode];
    const login = LOGIN_STYLES[mode];
    const navigation = useNavigation<NativeStackNavigationProp<FtpStackParamList>>();
    const [username, setUsername] = useState<string>("");
    const [password, setPassword] = useState<string>("");
    const [usernameError, setUsernameError] = useState<string>("");
    const [passwordError, setPasswordError] = useState<string>("");
    const [showPassword, setShowPassword] = useState<boolean>(false);
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
    const [canRetrySession, setCanRetrySession] = useState<boolean>(false);
    const [canOpenFiles, setCanOpenFiles] = useState<boolean>(false);
    const submitting = useRef<boolean>(false);
    const runAuthentication = useCallback(async (action: () => Promise<void>): Promise<void> => {
        if (submitting.current) {
            return;
        }

        submitting.current = true;
        setIsSubmitting(true);
        try {
            await action();
        } finally {
            submitting.current = false;
            setIsSubmitting(false);
        }
    }, []);
    const restoreSession = useCallback(() => {
        return runAuthentication(async () => {
            setCanRetrySession(false);
            const result = await authManager.restoreSessionResult();
            setCanOpenFiles(result.success);
            setCanRetrySession(!result.success && result.error?.code === "NETWORK_ERROR");
        });
    }, [authManager, runAuthentication]);

    async function handleLogin() {
        await runAuthentication(async () => {
            const result = await authManager.login({ username, password });
            const details = result.success ? undefined : result.details;
            if (result.success) {
                setCanOpenFiles(true);
            }

            setUsernameError(getValidationMessage(details, "username"));
            setPasswordError(getValidationMessage(details, "password"));
        });
    }

    useEffect(() => {
        void restoreSession();
    }, [restoreSession]);

    useEffect(() => {
        if (isAuthenticated && canOpenFiles && !isSubmitting) {
            navigation.replace("files");
        }
    }, [canOpenFiles, isAuthenticated, isSubmitting, navigation]);

    return (
        <View style={common.root}>
            <View style={login.container}>
                <Text style={login.label}>Usuario</Text>
                <TextInput
                    style={login.input}
                    value={username}
                    onChangeText={setUsername}
                    autoCapitalize="none"
                    autoCorrect={false}
                />
                {usernameError ? <Text style={login.error}>{usernameError}</Text> : null}
                <Text style={login.label}>Contraseña</Text>
                <View style={login.passwordField}>
                    <TextInput
                        style={login.passwordInput}
                        value={password}
                        onChangeText={setPassword}
                        returnKeyType="done"
                        onSubmitEditing={() => void handleLogin()}
                        secureTextEntry={!showPassword}
                    />
                    <Pressable onPress={() => setShowPassword((current) => !current)}>
                        <Ionicons
                            name={showPassword ? "eye-off-outline" : "eye-outline"}
                            color={theme.text}
                            size={24}
                        />
                    </Pressable>
                </View>
                {passwordError ? <Text style={login.error}>{passwordError}</Text> : null}
                <Pressable disabled={isSubmitting} style={login.submitButton} onPress={() => void handleLogin()}>
                    {isSubmitting ? (
                        <ActivityIndicator accessible accessibilityRole="progressbar" color={theme.text} />
                    ) : (
                        <Text style={login.submitText}>Iniciar sesión</Text>
                    )}
                </Pressable>
                {canRetrySession && (
                    <Pressable disabled={isSubmitting} style={login.submitButton} onPress={() => void restoreSession()}>
                        <Text style={login.submitText}>Reintentar sesión guardada</Text>
                    </Pressable>
                )}
            </View>
        </View>
    );
}
