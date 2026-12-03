import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
  TextInput,
  TouchableOpacity,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { spacing, fontSize, fontWeight, borderRadius } from '../theme/spacing';
import { Card, Button } from '../components/common';
import { RootStackParamList, Workout } from '../types';
import { useSettings } from '../context/SettingsContext';
import { getWorkoutById, calculateWorkoutVolume, deleteWorkout, renameWorkout } from '../services/workoutService';
import { parseLocalDate } from '../utils/date';
import { getWorkoutTitle, MAX_WORKOUT_NAME_LENGTH } from '../utils/workoutName';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;
type RouteProps = RouteProp<RootStackParamList, 'WorkoutDetail'>;

const WorkoutDetailScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteProps>();
  const { settings } = useSettings();
  const { workoutId } = route.params;

  const [workout, setWorkout] = useState<Workout | null>(null);
  const [loading, setLoading] = useState(true);
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [savingName, setSavingName] = useState(false);
  const nameSaveInFlight = useRef(false);

  useEffect(() => {
    loadWorkout();
  }, [workoutId]);

  const loadWorkout = async () => {
    try {
      const data = await getWorkoutById(workoutId);
      setWorkout(data);
    } catch (error) {
      console.error('Failed to load workout:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = () => {
    Alert.alert(
      'Delete Workout',
      'Are you sure you want to delete this workout? This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await deleteWorkout(workoutId);
            navigation.goBack();
          },
        },
      ]
    );
  };

  const saveName = async () => {
    if (nameSaveInFlight.current) return;
    nameSaveInFlight.current = true;
    setSavingName(true);
    setNameError('');
    try {
      const savedName = await renameWorkout(workoutId, name);
      setWorkout(current => current ? { ...current, name: savedName } : current);
      setEditingName(false);
    } catch (error) {
      setNameError(error instanceof Error ? error.message : 'Could not save the name. Please try again.');
    } finally {
      nameSaveInFlight.current = false;
      setSavingName(false);
    }
  };

  const formatVolume = (volume: number): string => {
    if (volume >= 1000) {
      return `${(volume / 1000).toFixed(1)}K`;
    }
    return volume.toLocaleString();
  };

  if (loading || !workout) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.loadingText}>Loading...</Text>
      </View>
    );
  }

  const totalVolume = calculateWorkoutVolume(workout);
  const totalSets = workout.exercises.reduce((sum, e) => sum + e.sets.length, 0);
  const totalReps = workout.exercises.reduce(
    (sum, e) => sum + e.sets.reduce((s, set) => s + set.reps, 0),
    0
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      {/* Header Stats */}
      <Card variant="elevated" style={styles.headerCard}>
        {editingName ? <View style={styles.nameEditor}>
          <Text style={styles.nameLabel}>Workout name</Text>
          <TextInput style={styles.nameInput} value={name} onChangeText={value => { setName(value); setNameError(''); }}
            accessibilityLabel="Workout name" autoFocus selectTextOnFocus maxLength={MAX_WORKOUT_NAME_LENGTH}
            editable={!savingName} placeholder="e.g. Push Day" placeholderTextColor={colors.textDisabled}
            returnKeyType="done" onSubmitEditing={saveName} />
          {!!nameError && <Text style={styles.nameError} accessibilityRole="alert">{nameError}</Text>}
          <View style={styles.nameActions}>
            <Button title="Cancel" variant="ghost" size="small" disabled={savingName} onPress={() => setEditingName(false)} style={{ flex: 1 }} />
            <Button title="Save name" size="small" loading={savingName} onPress={saveName} style={{ flex: 1 }} />
          </View>
        </View> : <View style={styles.nameRow}>
          <Text style={styles.workoutName}>{getWorkoutTitle(workout)}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Rename workout" style={styles.renameButton}
            onPress={() => { setName(workout.name || getWorkoutTitle(workout)); setNameError(''); setEditingName(true); }}>
            <Ionicons name="pencil-outline" size={21} color={colors.primaryLight} />
          </TouchableOpacity>
        </View>}
        <Text style={styles.date}>
          {parseLocalDate(workout.date).toLocaleDateString('en-US', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })}
        </Text>

        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{workout.exercises.length}</Text>
            <Text style={styles.statLabel}>Exercises</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{totalSets}</Text>
            <Text style={styles.statLabel}>Sets</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{totalReps}</Text>
            <Text style={styles.statLabel}>Reps</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{formatVolume(totalVolume)}</Text>
            <Text style={styles.statLabel}>{settings.weightUnit}</Text>
          </View>
        </View>
      </Card>

      {/* Exercises */}
      {workout.exercises.map((exercise) => {
        const exerciseVolume = exercise.sets
          .filter((s) => !s.isWarmup)
          .reduce((sum, s) => sum + s.weight * s.reps, 0);

        return (
          <Card key={exercise.id} variant="outlined" style={styles.exerciseCard}>
            <Text style={styles.exerciseName}>{exercise.exerciseName}</Text>
            <Text style={styles.muscleGroups}>
              {exercise.muscleGroups
                .map((mg) => mg.charAt(0).toUpperCase() + mg.slice(1).replace('_', ' '))
                .join(', ')}
            </Text>

            <View style={styles.setsTable}>
              <View style={styles.setsHeader}>
                <Text style={[styles.setHeaderText, styles.setCol]}>Set</Text>
                <Text style={[styles.setHeaderText, styles.weightCol]}>
                  {settings.weightUnit}
                </Text>
                <Text style={[styles.setHeaderText, styles.repsCol]}>Reps</Text>
                <Text style={[styles.setHeaderText, styles.volumeCol]}>Volume</Text>
              </View>

              {exercise.sets.map((set, index) => (
                <View key={set.id} style={styles.setRow}>
                  <Text style={[styles.setText, styles.setCol]}>
                    {set.isWarmup ? 'W' : index + 1}
                  </Text>
                  <Text style={[styles.setText, styles.weightCol]}>{set.weight}</Text>
                  <Text style={[styles.setText, styles.repsCol]}>{set.reps}</Text>
                  <Text style={[styles.setText, styles.volumeCol]}>
                    {set.weight * set.reps}
                  </Text>
                </View>
              ))}
            </View>

            <View style={styles.exerciseFooter}>
              <Text style={styles.exerciseVolume}>
                Total: {formatVolume(exerciseVolume)} {settings.weightUnit}
              </Text>
            </View>
          </Card>
        );
      })}

      {/* Notes */}
      {workout.notes && (
        <Card variant="outlined" style={styles.notesCard}>
          <Text style={styles.notesLabel}>Notes</Text>
          <Text style={styles.notesText}>{workout.notes}</Text>
        </Card>
      )}

      {/* Delete Button */}
      <Button
        title="Delete Workout"
        onPress={handleDelete}
        variant="outline"
        style={styles.deleteButton}
        textStyle={styles.deleteButtonText}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  workoutName: { flex: 1, color: colors.white, fontSize: fontSize.xl, fontWeight: fontWeight.bold },
  renameButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  nameEditor: { marginBottom: spacing.md },
  nameLabel: { color: colors.textSecondary, fontSize: fontSize.sm },
  nameInput: { color: colors.white, fontSize: fontSize.lg, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: borderRadius.md, padding: spacing.sm, marginTop: spacing.sm },
  nameActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  nameError: { color: colors.error, fontSize: fontSize.sm, marginTop: spacing.sm },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.md,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
  },
  headerCard: {
    marginBottom: spacing.lg,
  },
  date: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  stat: {
    alignItems: 'center',
  },
  statValue: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    color: colors.accent,
  },
  statLabel: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  exerciseCard: {
    marginBottom: spacing.md,
  },
  exerciseName: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
  muscleGroups: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
  setsTable: {
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingTop: spacing.sm,
  },
  setsHeader: {
    flexDirection: 'row',
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  setHeaderText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.medium,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  setRow: {
    flexDirection: 'row',
    paddingVertical: spacing.sm,
  },
  setText: {
    fontSize: fontSize.sm,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  setCol: {
    width: 40,
  },
  weightCol: {
    flex: 1,
  },
  repsCol: {
    flex: 1,
  },
  volumeCol: {
    flex: 1,
  },
  exerciseFooter: {
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingTop: spacing.sm,
    marginTop: spacing.sm,
    alignItems: 'flex-end',
  },
  exerciseVolume: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    color: colors.textPrimary,
  },
  notesCard: {
    marginBottom: spacing.lg,
  },
  notesLabel: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
  },
  notesText: {
    fontSize: fontSize.md,
    color: colors.textPrimary,
    lineHeight: 22,
  },
  deleteButton: {
    marginTop: spacing.lg,
    marginBottom: spacing.xl,
    borderColor: colors.error,
  },
  deleteButtonText: {
    color: colors.error,
  },
});

export default WorkoutDetailScreen;
