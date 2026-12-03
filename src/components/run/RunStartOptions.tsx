import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme/colors';

type Mode = 'outdoor' | 'indoor';

export function RunStartOptions({ activeMode, onChoose }: { activeMode?: Mode; onChoose: (mode: Mode) => void }) {
  return <View style={styles.group}>
    {(['outdoor', 'indoor'] as const).filter(mode => !activeMode || mode === activeMode).map(mode => {
      const indoor = mode === 'indoor';
      const name = indoor ? 'Treadmill' : 'Outdoor run';
      return <TouchableOpacity key={mode} accessibilityRole="button" style={[styles.option, (!indoor || activeMode) && styles.primary]} onPress={() => onChoose(mode)}>
        <View style={styles.icon}><Ionicons name={indoor ? 'fitness-outline' : 'navigate'} size={22} color={colors.white} /></View>
        <View style={styles.copy}>
          <Text style={styles.title}>{activeMode ? `Return to ${indoor ? 'treadmill run' : 'outdoor run'}` : name}</Text>
          <Text style={styles.subtitle}>{activeMode ? 'Your workout is still open' : indoor ? 'No GPS · Watch optional' : 'GPS distance and route'}</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.white} />
      </TouchableOpacity>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  group: { gap: 10 },
  option: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, minHeight: 72, borderRadius: 18, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 12 },
  primary: { backgroundColor: colors.primary, borderColor: colors.primary },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.24)' },
  copy: { flex: 1 },
  title: { color: colors.white, fontSize: 17, fontWeight: '800' },
  subtitle: { color: '#E0E0E0', fontSize: 12, marginTop: 4 },
});
