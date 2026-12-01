import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import type { FileSearchProps } from "../types/components";
import { FILE_SEARCH_TEXTS } from "../constants/ui";
import { FILE_SEARCH } from "../styles/components/style";
import AppDialog from "./dialog";
import { useTheme } from "./theme-provider";

export default function FileSearch(props: FileSearchProps) {
    const { name, extensions, selectedExtensions, onNameChange, onExtensionsChange, onClear } = props;
    const { controls, clearButton, input, picker, pickerText, options, option } = FILE_SEARCH;
    const { name: nameLabel, extensions: extensionsLabel, allExtensions, noExtension, clear } = FILE_SEARCH_TEXTS;
    const { theme } = useTheme();
    const [pickerVisible, setPickerVisible] = useState<boolean>(false);
    const label =
        selectedExtensions.length === 0
            ? allExtensions
            : selectedExtensions.map((extension) => (extension ? `.${extension}` : noExtension)).join(", ");

    function toggleExtension(extension: string): void {
        onExtensionsChange(
            selectedExtensions.includes(extension)
                ? selectedExtensions.filter((selected) => selected !== extension)
                : [...selectedExtensions, extension]
        );
    }

    return (
        <View style={controls}>
            <Pressable accessibilityRole="button" accessibilityLabel={clear} onPress={onClear} style={clearButton}>
                <Ionicons name="close-circle-outline" size={22} color={theme.danger} />
            </Pressable>
            <TextInput
                accessibilityLabel={nameLabel}
                placeholder={nameLabel}
                placeholderTextColor={theme.textMuted}
                value={name}
                onChangeText={onNameChange}
                autoCapitalize="none"
                autoCorrect={false}
                style={[input, { color: theme.text, borderColor: theme.border }]}
            />
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={extensionsLabel}
                onPress={() => setPickerVisible(true)}
                style={[picker, { borderColor: theme.border }]}
            >
                <Text numberOfLines={1} style={[pickerText, { color: theme.text }]}>
                    {label}
                </Text>
                <Ionicons name="chevron-down" size={16} color={theme.text} />
            </Pressable>
            <AppDialog visible={pickerVisible} title={extensionsLabel} onAccept={() => setPickerVisible(false)}>
                <ScrollView style={options}>
                    <Pressable
                        accessibilityRole="radio"
                        accessibilityState={{ checked: selectedExtensions.length === 0 }}
                        onPress={() => onExtensionsChange([])}
                        style={option}
                    >
                        <Ionicons
                            name={selectedExtensions.length === 0 ? "radio-button-on" : "radio-button-off"}
                            size={20}
                            color={theme.accent}
                        />
                        <Text style={{ color: theme.text }}>{allExtensions}</Text>
                    </Pressable>
                    {extensions.map((extension) => {
                        const selected = selectedExtensions.includes(extension);
                        return (
                            <Pressable
                                key={extension}
                                accessibilityRole="checkbox"
                                accessibilityLabel={extension ? `.${extension}` : noExtension}
                                accessibilityState={{ checked: selected }}
                                onPress={() => toggleExtension(extension)}
                                style={option}
                            >
                                <Ionicons
                                    name={selected ? "checkbox-outline" : "square-outline"}
                                    size={20}
                                    color={theme.accent}
                                />
                                <Text style={{ color: theme.text }}>{extension ? `.${extension}` : noExtension}</Text>
                            </Pressable>
                        );
                    })}
                </ScrollView>
            </AppDialog>
        </View>
    );
}
