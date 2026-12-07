import { AsyncData, Option, Result } from "@swan-io/boxed";
import { useDeferredQuery } from "@swan-io/graphql-client";
import { Box } from "@swan-io/lake/src/components/Box";
import { LakeAlert } from "@swan-io/lake/src/components/LakeAlert";
import { LakeButton, LakeButtonGroup } from "@swan-io/lake/src/components/LakeButton";
import { LakeLabelledCheckbox } from "@swan-io/lake/src/components/LakeCheckbox";
import { LakeLabel } from "@swan-io/lake/src/components/LakeLabel";
import { LakeText } from "@swan-io/lake/src/components/LakeText";
import { LakeTextInput } from "@swan-io/lake/src/components/LakeTextInput";
import { ResponsiveContainer } from "@swan-io/lake/src/components/ResponsiveContainer";
import { Space } from "@swan-io/lake/src/components/Space";
import { Tile } from "@swan-io/lake/src/components/Tile";
import { commonStyles } from "@swan-io/lake/src/constants/commonStyles";
import { animations, colors, spacings } from "@swan-io/lake/src/constants/design";
import { isNotNullish } from "@swan-io/lake/src/utils/nullish";
import { printIbanFormat, validateIban } from "@swan-io/shared-business/src/utils/validation";
import { combineValidators, useForm } from "@swan-io/use-form";
import { electronicFormat } from "iban";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { P, match } from "ts-pattern";
import {
  AccountCountry,
  GetIbanValidationDocument,
} from "../graphql/partner";
import { t } from "../utils/i18n";
import { validateBeneficiaryName, validateRequired } from "../utils/validations";

export type SepaBeneficiary = ({ kind: "new"; save: boolean } | { kind: "saved"; id: string }) & {
  name: string;
  iban: string;
};

const styles = StyleSheet.create({
  summaryContents: {
    ...commonStyles.fill,
  },
  loaderBox: {
    backgroundColor: colors.gray[50],
    borderTopColor: colors.gray[200],
    borderTopWidth: 1,
    padding: spacings[24],
  },
});

type Props = {
  mode: "add" | "continue";
  accountCountry: AccountCountry;
  accountId: string;
  submitting?: boolean;
  onPressSubmit: (beneficiary: SepaBeneficiary) => void;
  onPressPrevious?: () => void;
  // Enforce prefill with new beneficiary data only
  initialBeneficiary?: Extract<SepaBeneficiary, { kind: "new" }>;
  saveCheckboxVisible: boolean;
};

export const BeneficiarySepaWizardForm = ({
  mode,
  accountCountry,
  accountId,
  submitting = false,
  initialBeneficiary,
  saveCheckboxVisible,
  onPressSubmit,
  onPressPrevious,
}: Props) => {
  const [saveBeneficiary, setSaveBeneficiary] = useState(
    saveCheckboxVisible && initialBeneficiary?.kind === "new" && initialBeneficiary.save,
  );

  const [ibanVerification, { query: queryIbanVerification, reset: resetIbanVerification }] =
    useDeferredQuery(GetIbanValidationDocument, { debounce: 500 });

  const { Field, listenFields, submitForm } = useForm({
    name: {
      initialValue: initialBeneficiary?.name ?? "",
      validate: validateBeneficiaryName,
    },
    iban: {
      initialValue: initialBeneficiary?.iban ?? "",
      sanitize: electronicFormat,
      validate: combineValidators(validateRequired, validateIban),
    },
  });

  useEffect(() => {
    return listenFields(["iban"], ({ iban }) => {
      if (iban.valid) {
        const isTransferFromDutchAccountToDutchIBAN =
          accountCountry === "NLD" && iban.value.startsWith("NL");

        if (!isTransferFromDutchAccountToDutchIBAN) {
          queryIbanVerification({
            iban: electronicFormat(iban.value),
          });
        }
      } else {
        resetIbanVerification();
      }
    });
  }, [
    accountCountry,
    listenFields,
    queryIbanVerification,
    resetIbanVerification,
  ]);

  const handleOnPressSubmit = () => {
    submitForm({
      onSuccess: values => {
        Option.allFromDict(values).map(beneficiary =>
          onPressSubmit({ kind: "new", save: saveBeneficiary, ...beneficiary }),
        );
      },
    });
  };

  return (
    <>
          <Tile
            style={animations.fadeAndSlideInFromBottom.enter}
            footer={match({
              ibanVerification: ibanVerification.mapOk(query => query.ibanValidation),
            })
              .with(
                { ibanVerification: AsyncData.P.Loading },
                () => (
                  <Box alignItems="center" justifyContent="center" style={styles.loaderBox}>
                    <ActivityIndicator color={colors.gray[500]} />
                  </Box>
                ),
              )
              .with(
                {
                  ibanVerification: AsyncData.P.Done(
                    Result.P.Ok({ __typename: "ValidIban", bank: P.select() }),
                  ),
                },
                ({ name, address }) => (
                  <LakeAlert
                    anchored={true}
                    variant="neutral"
                    title={t("transfer.new.bankInformation")}
                  >
                    <LakeText>{name}</LakeText>

                    {match(address)
                      .with(
                        { addressLine1: P.string, postalCode: P.string, city: P.string },
                        ({ addressLine1, postalCode, city }) => (
                          <LakeText>
                            {addressLine1}, {postalCode} {city}
                          </LakeText>
                        ),
                      )
                      .otherwise(() => null)}
                  </LakeAlert>
                ),
              )
              .otherwise(() => null)}
          >
            <LakeLabel
              label={t("transfer.new.beneficiary.name")}
              render={id => (
                <Field name="name">
                  {({ value, onChange, onBlur, error, valid, ref }) => {

                    return (
                      <LakeTextInput
                        id={id}
                        ref={ref}
                        value={value}
                        error={error}
                        valid={valid}
                        onChangeText={onChange}
                        onBlur={onBlur}
                      />
                    );
                  }}
                </Field>
              )}
            />

            <LakeLabel
              label={t("transfer.new.iban.label")}
              render={id => (
                <Field name="iban">
                  {({ value, onChange, onBlur, error, valid, ref }) => {

                    return (
                      <LakeTextInput
                        id={id}
                        ref={ref}
                        placeholder={t("transfer.new.iban.placeholder")}
                        value={printIbanFormat(value)}
                        error={error}
                        valid={valid}
                        onChangeText={onChange}
                        onBlur={onBlur}
                      />
                    );
                  }}
                </Field>
              )}
            />

            {saveCheckboxVisible && (
              <>
                <Space height={4} />

                <LakeLabelledCheckbox
                  label={t("transfer.new.beneficiary.save")}
                  value={saveBeneficiary}
                  onValueChange={setSaveBeneficiary}
                />
              </>
            )}
          </Tile>

      <Space height={16} />

      <ResponsiveContainer breakpoint={800}>
        {({ small }) => (
          <LakeButtonGroup>
            {isNotNullish(onPressPrevious) && (
              <LakeButton
                mode="secondary"
                color="gray"
                onPress={onPressPrevious}
                grow={small}
                disabled={submitting}
              >
                {t("common.previous")}
              </LakeButton>
            )}

            <LakeButton
              color="current"
              onPress={handleOnPressSubmit}
              grow={small}
              loading={submitting}
              icon={mode === "add" ? "add-circle-filled" : undefined}
            >
              {mode === "add" ? t("common.add") : t("common.continue")}
            </LakeButton>
          </LakeButtonGroup>
        )}
      </ResponsiveContainer>
    </>
  );
};

type SummaryProps = {
  beneficiary: SepaBeneficiary;
  isMobile: boolean;
  onPressEdit?: () => void;
};

export const TransferWizardBeneficiarySummary = ({
  isMobile,
  beneficiary,
  onPressEdit,
}: SummaryProps) => {
  return (
    <Tile selected={false}>
      <Box direction="row">
        <View style={styles.summaryContents}>
          <LakeText variant="medium" color={colors.gray[900]}>
            {t("transfer.new.beneficiary")}
          </LakeText>

          <Space height={8} />

          <LakeText variant="medium" color={colors.gray[700]}>
            {beneficiary.name}
          </LakeText>

          <LakeText variant="smallRegular" color={colors.gray[500]}>
            {printIbanFormat(beneficiary.iban)}
          </LakeText>
        </View>

        {isNotNullish(onPressEdit) && (
          <LakeButton
            mode="tertiary"
            icon="edit-regular"
            ariaLabel={t("common.edit")}
            onPress={onPressEdit}
          >
            {isMobile ? null : t("common.edit")}
          </LakeButton>
        )}
      </Box>
    </Tile>
  );
};
