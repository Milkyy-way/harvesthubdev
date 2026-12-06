import { useLocalSearchParams } from 'expo-router';
import { HowItWorksPage } from '../../../components/learn/HowItWorksPage';

// How group deals (/learn/deals) and neighborhood pods (/learn/pods) work, for a farm.
export default function FarmerLearnScreen() {
  const { topic } = useLocalSearchParams<{ topic: string }>();
  return <HowItWorksPage audience="farmer" topic={topic} />;
}
